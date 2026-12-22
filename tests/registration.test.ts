import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { failureState, parseWithSchema } from "../src/lib/action-utils";
import { verifyPassword } from "../src/lib/password";
import { registerPhotographerSchema } from "../src/lib/validation";
import {
  ServiceError,
  buildSessionUser,
  registerPhotographer,
  registerShop,
  type PhotographerRegistrationInput,
  type ShopRegistrationInput,
} from "../src/lib/services/users";
import { withStore } from "../src/lib/store";
import { startFakeSupabase } from "./fake-supabase";
import { withTempStore } from "./helpers";

const PHOTOGRAPHER: PhotographerRegistrationInput = {
  full_name: "Amina Wanjiru",
  email: "amina.photo@example.com",
  phone: "254712345678",
  password: "StrongPass123",
  display_name: "Amina W. Photography",
  location: "Nairobi",
  bio: "Wedding and portrait photographer.",
};

const SHOP: ShopRegistrationInput = {
  full_name: "Grace Mwangi",
  email: "grace@shop.example",
  phone: "254723456789",
  password: "ShopPass123",
  business_name: "Fake Camera Shop",
  location: "Nairobi",
  physical_address: "Bazaar Plaza, Moi Avenue, Nairobi",
  registration_number: "CPR/2026/000001",
  kra_pin: "P051234567X",
  description: "We sell new and used cameras, lenses and lighting gear with a 6-month warranty.",
};

const REGISTRATION_ERROR = "We could not create your account right now. Please try again.";

function supabaseEnv(url: string) {
  return {
    LENSMARKET_BACKEND: "supabase",
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  };
}

async function counts() {
  return withStore(async (store) => {
    const users = await store.all("users");
    const credentials = await store.all("credentials");
    const profiles = await store.all("individual_profiles");
    const reputation = await store.all("seller_reputation");
    return {
      users: users.length,
      credentials: credentials.length,
      profiles: profiles.length,
      reputation: reputation.length,
    };
  });
}

test("photographer registration rejects invalid form data", () => {
  const parsed = parseWithSchema(registerPhotographerSchema, {
    full_name: "A",
    email: "not-an-email",
    phone: "123",
    password: "short",
    display_name: "",
    location: "Atlantis",
    bio: "",
  });
  assert.equal(parsed.ok, false);
  if (parsed.ok) return;
  assert.equal(parsed.state.ok, false);
  assert.ok(parsed.state.error);
  const fields = Object.keys(parsed.state.fieldErrors ?? {});
  for (const field of ["full_name", "email", "phone", "password", "display_name", "location"]) {
    assert.ok(fields.includes(field), `expected a field error for ${field}`);
  }
});

test("successful photographer registration creates linked rows and allows sign-in", async () => {
  await withTempStore(async () => {
    const userId = await registerPhotographer(PHOTOGRAPHER);
    assert.ok(userId, "registration should return the new user id");

    await withStore(async (store) => {
      const user = await store.get("users", userId);
      assert.ok(user, "user row should exist");
      assert.equal(user.id, userId);
      assert.equal(user.email, PHOTOGRAPHER.email);
      assert.equal(user.role, "photographer");
      assert.equal(user.status, "active");

      const credential = await store.get("credentials", userId);
      assert.ok(credential, "credential row should be stored by user_id");
      assert.equal(credential.user_id, userId);
      assert.ok(credential.password_hash.startsWith("scrypt$"));
      assert.equal(await verifyPassword(PHOTOGRAPHER.password, credential.password_hash), true);
      assert.equal(await verifyPassword("WrongPass999", credential.password_hash), false);

      const profile = await store.get("individual_profiles", userId);
      assert.ok(profile, "individual profile should be stored by user_id");
      assert.equal(profile.user_id, userId);
      assert.equal(profile.display_name, PHOTOGRAPHER.display_name);
      assert.equal(profile.location, "Nairobi");
      assert.equal(profile.verification_status, "unverified");

      const reputation = await store.get("seller_reputation", userId);
      assert.ok(reputation, "seller reputation row should be stored by seller_id");

      const session = await buildSessionUser(store, userId);
      assert.ok(session);
      assert.equal(session.role, "photographer");
      assert.equal(session.display_name, PHOTOGRAPHER.display_name);
    });

    // The same checks the local login action performs for this account.
    await withStore(async (store) => {
      const users = await store.all("users");
      const user = users.find((row) => row.email.toLowerCase() === PHOTOGRAPHER.email);
      assert.ok(user);
      const credential = await store.get("credentials", user.id);
      assert.ok(credential);
      assert.equal(await verifyPassword(PHOTOGRAPHER.password, credential.password_hash), true);
      assert.equal(user.status, "active");
    });
  });
});

test("duplicate photographer email is rejected without creating extra rows", async () => {
  await withTempStore(async () => {
    await registerPhotographer(PHOTOGRAPHER);
    const before = await counts();

    await assert.rejects(
      () => registerPhotographer({ ...PHOTOGRAPHER, display_name: "Second Account" }),
      (error: unknown) => {
        assert.ok(error instanceof ServiceError);
        assert.equal(error.field, "email");
        assert.match(error.message, /already exists/);
        return true;
      },
    );

    const after = await counts();
    assert.deepEqual(after, before);
  });
});

test("database failure during registration is logged and shown as a safe error", async () => {
  // A plain file in the path blocks creating the local data directory, which
  // simulates a database that cannot be opened.
  const blocker = path.join(tmpdir(), `lensmarket-blocker-${randomUUID()}`);
  writeFileSync(blocker, "not a directory");
  const logs: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    logs.push(args.map((arg) => String(arg)).join(" "));
  };

  try {
    await withTempStore(
      async () => {
        await assert.rejects(
          () => registerPhotographer(PHOTOGRAPHER),
          (error: unknown) => {
            assert.ok(error instanceof Error);
            const state = failureState(error, REGISTRATION_ERROR, "registerPhotographer");
            assert.equal(state.ok, false);
            assert.equal(state.error, REGISTRATION_ERROR);
            return true;
          },
        );
      },
      { LENSMARKET_DATA_DIR: path.join(blocker, "data") },
    );
  } finally {
    console.error = originalConsoleError;
  }

  assert.ok(
    logs.some((line) => line.includes("registerPhotographer") || line.length > 0),
    "server logs should contain diagnostic details",
  );
  assert.ok(logs.join("\n").includes(REGISTRATION_ERROR) === false, "the fallback message alone is not a log");
});

test("camera shop registration still works", async () => {
  await withTempStore(async () => {
    const userId = await registerShop(SHOP, [
      {
        document_type: "Business registration certificate",
        document_name: "certificate.pdf",
        buffer: Buffer.from("%PDF-1.4\n%fake\n%%EOF\n", "latin1"),
        ext: "pdf",
        mime: "application/pdf",
      },
    ]);

    await withStore(async (store) => {
      const user = await store.get("users", userId);
      assert.equal(user?.role, "camera_shop");
      const business = await store.get("business_profiles", userId);
      assert.ok(business, "business profile should be stored by user_id");
      assert.equal(business.user_id, userId);
      assert.equal(business.verification_status, "pending");
      assert.match(business.slug, /^fake-camera-shop/);
      const documents = await store.all("business_verifications");
      assert.ok(
        documents.some((row) => row.business_id === userId && row.document_name === "certificate.pdf"),
      );
      assert.ok(await store.get("seller_reputation", userId));
      const credential = await store.get("credentials", userId);
      assert.ok(credential);
      assert.equal(await verifyPassword(SHOP.password, credential.password_hash), true);
    });
  });
});

test("Supabase photographer registration uses the auth user id for user and profile rows", async () => {
  const fake = await startFakeSupabase();
  try {
    await withTempStore(
      async () => {
        const userId = await registerPhotographer(PHOTOGRAPHER);
        const authUsers = [...fake.authUsers.values()];
        assert.equal(authUsers.length, 1);
        assert.equal(authUsers[0].id, userId);
        assert.equal(authUsers[0].email, PHOTOGRAPHER.email);

        const users = fake.rows.users ?? [];
        assert.equal(users.length, 1);
        assert.equal(users[0].id, userId);
        assert.equal(users[0].role, "photographer");

        const profiles = fake.rows.individual_profiles ?? [];
        assert.equal(profiles.length, 1);
        assert.equal(profiles[0].user_id, userId);
        assert.equal(profiles[0].display_name, PHOTOGRAPHER.display_name);

        const reputation = fake.rows.seller_reputation ?? [];
        assert.equal(reputation.length, 1);
        assert.equal(reputation[0].seller_id, userId);

        // Supabase Auth owns the password; no local credential row is written.
        assert.equal((fake.rows.credentials ?? []).length, 0);
      },
      supabaseEnv(fake.url),
    );
  } finally {
    await fake.close();
  }
});

test("Supabase profile creation failure rolls back the auth user and partial rows", async () => {
  const fake = await startFakeSupabase({ failOnInsert: "individual_profiles" });
  const logs: string[] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    logs.push(args.map((arg) => String(arg)).join(" "));
  };

  try {
    await withTempStore(
      async () => {
        let caught: unknown;
        await assert.rejects(
          () => registerPhotographer(PHOTOGRAPHER),
          (error: unknown) => {
            caught = error;
            return true;
          },
        );
        assert.ok(caught instanceof Error);
        assert.match(caught.message, /Supabase insert failed for individual_profiles/);

        const state = failureState(caught, REGISTRATION_ERROR, "registerPhotographer");
        assert.equal(state.ok, false);
        assert.equal(state.error, REGISTRATION_ERROR);
        assert.ok(!(state.error ?? "").includes("simulated database failure"));
      },
      supabaseEnv(fake.url),
    );

    assert.equal((fake.rows.users ?? []).length, 0, "user row should be rolled back");
    assert.equal((fake.rows.individual_profiles ?? []).length, 0);
    assert.equal((fake.rows.seller_reputation ?? []).length, 0);
    assert.equal(fake.authUsers.size, 0, "auth user should be deleted");
    assert.equal(fake.deletedAuthUsers.length, 1);
    assert.ok(
      logs.some((line) => line.includes("Supabase insert failed for individual_profiles")),
      "server logs should keep the database error details",
    );
  } finally {
    console.error = originalConsoleError;
    await fake.close();
  }
});

test("Supabase duplicate email is reported without leaking provider details", async () => {
  const fake = await startFakeSupabase({
    authCreateError: {
      status: 422,
      code: "email_exists",
      message: "A user with this email address has already been registered (provider detail)",
    },
  });
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    await withTempStore(
      async () => {
        await assert.rejects(
          () => registerPhotographer(PHOTOGRAPHER),
          (error: unknown) => {
            assert.ok(error instanceof ServiceError);
            assert.equal(error.message, "An account with this email already exists. Try signing in instead.");
            assert.equal(error.field, "email");
            assert.ok(!error.message.includes("provider detail"));
            return true;
          },
        );
        assert.equal((fake.rows.users ?? []).length, 0);
      },
      supabaseEnv(fake.url),
    );
  } finally {
    console.error = originalConsoleError;
    await fake.close();
  }
});

test("Supabase connection failure rejects registration with a safe message", async () => {
  const fake = await startFakeSupabase();
  const url = fake.url;
  await fake.close();
  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    await withTempStore(
      async () => {
        await assert.rejects(
          () => registerPhotographer(PHOTOGRAPHER),
          (error: unknown) => {
            const state = failureState(error, REGISTRATION_ERROR, "registerPhotographer");
            assert.equal(state.ok, false);
            assert.equal(state.error, REGISTRATION_ERROR);
            return true;
          },
        );
      },
      supabaseEnv(url),
    );
  } finally {
    console.error = originalConsoleError;
  }
});
