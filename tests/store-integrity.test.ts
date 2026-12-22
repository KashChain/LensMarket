import assert from "node:assert/strict";
import test from "node:test";
import { primaryKeyColumn } from "../src/lib/store/types";
import { withTempStore } from "./helpers";

test("store primary-key mapping covers the four non-id tables", () => {
  assert.equal(primaryKeyColumn("individual_profiles"), "user_id");
  assert.equal(primaryKeyColumn("business_profiles"), "user_id");
  assert.equal(primaryKeyColumn("seller_reputation"), "seller_id");
  assert.equal(primaryKeyColumn("credentials"), "user_id");
  assert.equal(primaryKeyColumn("users"), "id");
  assert.equal(primaryKeyColumn("orders"), "id");
});

test("photographer profile updates work by user_id", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { updatePhotographerProfile } = await import("../src/lib/services/users");

    let brianId = "";
    await withStore(async (store) => {
      const users = await store.all("users");
      const brian = users.find((user) => user.email === "brian@example.com");
      assert.ok(brian, "seeded photographer should exist");
      brianId = brian.id;
      const profile = await store.get("individual_profiles", brian.id);
      assert.ok(profile, "profile should be found by user_id");
      assert.equal(profile.user_id, brian.id);
    });

    await updatePhotographerProfile(brianId, {
      display_name: "Brian Ochieng Updated",
      location: "Nairobi",
      bio: "Updated bio for the test.",
      phone: "254700000001",
    });

    await withStore(async (store) => {
      const profile = await store.get("individual_profiles", brianId);
      assert.ok(profile);
      assert.equal(profile.display_name, "Brian Ochieng Updated");
      assert.equal(profile.bio, "Updated bio for the test.");
      const user = await store.get("users", brianId);
      assert.equal(user?.phone, "254700000001");
    });
  });
});

test("user credential retrieval and update work by user_id", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");

    await withStore(async (store) => {
      const users = await store.all("users");
      const brian = users.find((user) => user.email === "brian@example.com");
      assert.ok(brian);
      const credential = await store.get("credentials", brian.id);
      assert.ok(credential, "credential should be found by user_id");
      assert.equal(credential.user_id, brian.id);
      assert.ok(credential.password_hash.startsWith("scrypt$"));

      const updated = await store.update("credentials", brian.id, {
        password_hash: "scrypt$updated",
      });
      assert.equal(updated?.password_hash, "scrypt$updated");
      const reread = await store.get("credentials", brian.id);
      assert.equal(reread?.password_hash, "scrypt$updated");

      await store.remove("credentials", brian.id);
      assert.equal(await store.get("credentials", brian.id), null);
    });
  });
});

test("camera shop verification updates business_profiles by user_id", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { buildSessionUser } = await import("../src/lib/services/users");
    const { reviewShopVerification } = await import("../src/lib/services/admin");

    let adminId = "";
    let shopUserId = "";
    await withStore(async (store) => {
      const users = await store.all("users");
      const admin = users.find((user) => user.email === "admin@lensmarket.co.ke");
      const shop = users.find((user) => user.email === "shop@lensloft.co.ke");
      assert.ok(admin && shop);
      adminId = admin.id;
      shopUserId = shop.id;
      const adminSession = await buildSessionUser(store, admin.id);
      assert.ok(adminSession && adminSession.role === "admin");
      await reviewShopVerification(store, adminSession, shop.id, "verified", "Documents checked by test");
    });

    await withStore(async (store) => {
      const business = await store.get("business_profiles", shopUserId);
      assert.ok(business, "shop profile should be found by user_id");
      assert.equal(business.verification_status, "verified");
      assert.equal(business.verified_by, adminId);
      assert.ok(business.verified_at);
      const notifications = await store.all("notifications");
      assert.ok(
        notifications.some((row) => row.user_id === shopUserId && row.type === "shop_verified"),
      );
    });
  });
});

test("seller reputation updates work by seller_id", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { recomputeSellerReputation } = await import("../src/lib/services/trust");

    await withStore(async (store) => {
      const reviews = await store.all("seller_reviews");
      assert.ok(reviews.length > 0, "seed data should include at least one review");
      const sellerId = reviews[0].seller_id;
      const before = await store.get("seller_reputation", sellerId);
      assert.ok(before, "reputation should be found by seller_id");

      await store.update("seller_reputation", sellerId, {
        rating_avg: 0,
        rating_count: 0,
        verified_reviews: 0,
      });
      const recomputed = await recomputeSellerReputation(store, sellerId);
      const after = await store.get("seller_reputation", sellerId);
      assert.ok(after);
      assert.equal(after.seller_id, sellerId);
      assert.ok(after.rating_count > 0);
      assert.equal(after.rating_count, recomputed.rating_count);
      assert.equal(after.rating_avg, recomputed.rating_avg);
    });
  });
});

test("administrator actions reject non-admin users", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { buildSessionUser } = await import("../src/lib/services/users");
    const { getAdminDashboardData, reviewShopVerification } = await import("../src/lib/services/admin");
    const { markPaymentRefunded } = await import("../src/lib/services/orders");

    await withStore(async (store) => {
      const users = await store.all("users");
      const brian = users.find((user) => user.email === "brian@example.com");
      const shop = users.find((user) => user.email === "shop@lensloft.co.ke");
      assert.ok(brian && shop);
      const session = await buildSessionUser(store, brian.id);
      assert.ok(session);
      assert.equal(session.role, "photographer");

      await assert.rejects(
        () => reviewShopVerification(store, session, shop.id, "verified", "attempt"),
        /Administrator access is required/,
      );
      await assert.rejects(
        () => getAdminDashboardData(store, session),
        /Administrator access is required/,
      );
      await assert.rejects(
        () => markPaymentRefunded(store, session, "any-payment-id", "note"),
        /Administrator access is required/,
      );
    });
  });
});
