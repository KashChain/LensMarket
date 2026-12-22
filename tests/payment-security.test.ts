import assert from "node:assert/strict";
import test from "node:test";
import { newId, randomCode } from "../src/lib/crypto";
import type { DataStore } from "../src/lib/store";
import { withEnv, withTempStore } from "./helpers";

interface FixtureOptions {
  method: "mpesa" | "ckb";
  environment: "production" | "simulation";
  withSecondPayment?: boolean;
}

async function createPendingOrderFixture(store: DataStore, options: FixtureOptions) {
  const users = await store.all("users");
  const buyer = users.find((user) => user.email === "faith@example.com");
  const seller = users.find((user) => user.email === "brian@example.com");
  assert.ok(buyer && seller, "seeded buyer and seller should exist");
  const product = (await store.all("products")).find(
    (row) => row.seller_id === seller.id && row.stock > 0,
  );
  assert.ok(product, "seeded seller should have a product in stock");

  const now = new Date().toISOString();
  const orderId = newId();
  const paymentId = newId();
  const orderNumber = `LM-TEST-${randomCode(6)}`;
  const verificationCode = `LMV-TEST-${randomCode(4)}-${randomCode(4)}`;

  await store.insert("orders", {
    id: orderId,
    order_number: orderNumber,
    buyer_id: buyer.id,
    seller_id: seller.id,
    status: "pending_payment",
    payment_method: options.method,
    payment_status: "pending",
    payment_environment: options.environment,
    subtotal_kes: product.price_kes,
    total_kes: product.price_kes,
    delivery_method: "pickup",
    delivery_address: null,
    buyer_phone: "254712345014",
    buyer_note: null,
    verification_code: verificationCode,
    is_demo: false,
    paid_at: null,
    completed_at: null,
    cancelled_at: null,
    dispute_reason: null,
    created_at: now,
    updated_at: now,
  });

  await store.insert("order_items", {
    id: newId(),
    order_id: orderId,
    product_id: product.id,
    title_snapshot: product.title,
    image_url_snapshot: null,
    condition_snapshot: product.condition,
    equipment_id: product.equipment_id,
    unit_price_kes: product.price_kes,
    quantity: 1,
    line_total_kes: product.price_kes,
    created_at: now,
  });

  const paymentRow = (id: string) => ({
    id,
    order_id: orderId,
    method: options.method,
    amount_kes: product.price_kes,
    amount_ckb: options.method === "ckb" ? "1.00" : null,
    status: "pending" as const,
    environment: options.environment,
    provider_ref: null,
    failure_reason: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
  });
  await store.insert("payments", paymentRow(paymentId));

  let secondPaymentId: string | null = null;
  if (options.withSecondPayment) {
    secondPaymentId = newId();
    await store.insert("payments", paymentRow(secondPaymentId));
  }

  return { orderId, paymentId, secondPaymentId, buyerId: buyer.id, sellerId: seller.id };
}

test("simulation flows are blocked when PAYMENT_SIMULATION_MODE is not enabled", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { buildSessionUser } = await import("../src/lib/services/users");
    const { simulateCkbPayment, simulateMpesaOutcome } = await import("../src/lib/services/payments");

    await withStore(async (store) => {
      const fixture = await createPendingOrderFixture(store, {
        method: "mpesa",
        environment: "simulation",
      });
      const buyer = await buildSessionUser(store, fixture.buyerId);
      assert.ok(buyer);

      const mpesa = await simulateMpesaOutcome(store, buyer, fixture.orderId, "success");
      assert.equal(mpesa.ok, false);
      assert.match(mpesa.error ?? "", /simulation is disabled/i);

      const ckbFixture = await createPendingOrderFixture(store, {
        method: "ckb",
        environment: "simulation",
      });
      const ckb = await simulateCkbPayment(store, buyer, ckbFixture.orderId);
      assert.equal(ckb.ok, false);
      assert.match(ckb.error ?? "", /simulation is disabled/i);

      // Simulated M-Pesa initiation must also be unavailable.
      const { initiateMpesaPayment } = await import("../src/lib/services/payments");
      const initiated = await initiateMpesaPayment(store, buyer, fixture.orderId);
      assert.equal(initiated.ok, false);
    });
  });
});

test("simulated payment cannot settle a live production order", async () => {
  await withTempStore(
    async () => {
      const { withStore } = await import("../src/lib/store");
      const { settleSuccessfulPayment } = await import("../src/lib/services/orders");

      let orderId = "";
      let paymentId = "";
      await withStore(async (store) => {
        const fixture = await createPendingOrderFixture(store, {
          method: "mpesa",
          environment: "production",
        });
        orderId = fixture.orderId;
        paymentId = fixture.paymentId;
      });

      await assert.rejects(
        () =>
          withStore((store) =>
            settleSuccessfulPayment(store, {
              orderId,
              paymentId,
              providerRef: "SIM-TEST",
              environment: "simulation",
            }),
          ),
        /cannot settle a live production order/i,
      );

      await withStore(async (store) => {
        const order = await store.get("orders", orderId);
        const payment = await store.get("payments", paymentId);
        assert.equal(order?.status, "pending_payment");
        assert.equal(payment?.status, "pending");
      });
    },
    { PAYMENT_SIMULATION_MODE: "true" },
  );
});

test("simulated payment cannot settle a live order and simulateMpesa/simulateCkb reject live orders", async () => {
  await withTempStore(
    async () => {
      const { withStore } = await import("../src/lib/store");
      const { buildSessionUser } = await import("../src/lib/services/users");
      const { simulateCkbPayment, simulateMpesaOutcome } = await import("../src/lib/services/payments");

      await withStore(async (store) => {
        const mpesaFixture = await createPendingOrderFixture(store, {
          method: "mpesa",
          environment: "production",
        });
        const buyer = await buildSessionUser(store, mpesaFixture.buyerId);
        assert.ok(buyer);
        const mpesa = await simulateMpesaOutcome(store, buyer, mpesaFixture.orderId, "success");
        assert.equal(mpesa.ok, false);
        assert.match(mpesa.error ?? "", /cannot settle a live production order/i);

        const ckbFixture = await createPendingOrderFixture(store, {
          method: "ckb",
          environment: "production",
        });
        const ckb = await simulateCkbPayment(store, buyer, ckbFixture.orderId);
        assert.equal(ckb.ok, false);
        assert.match(ckb.error ?? "", /cannot settle a live production order/i);
      });
    },
    { PAYMENT_SIMULATION_MODE: "true" },
  );
});

test("simulated settlement works for simulated orders and is idempotent", async () => {
  await withTempStore(
    async () => {
      const { withStore } = await import("../src/lib/store");
      const { settleSuccessfulPayment } = await import("../src/lib/services/orders");

      let orderId = "";
      let paymentId = "";
      let secondPaymentId = "";
      await withStore(async (store) => {
        const fixture = await createPendingOrderFixture(store, {
          method: "mpesa",
          environment: "simulation",
          withSecondPayment: true,
        });
        orderId = fixture.orderId;
        paymentId = fixture.paymentId;
        secondPaymentId = fixture.secondPaymentId!;
      });

      const first = await withStore((store) =>
        settleSuccessfulPayment(store, {
          orderId,
          paymentId,
          providerRef: "SIM-TEST",
          environment: "simulation",
        }),
      );
      assert.equal(first.settled, true);
      assert.notEqual(first.alreadySettled, true);

      const second = await withStore((store) =>
        settleSuccessfulPayment(store, {
          orderId,
          paymentId,
          providerRef: "SIM-TEST",
          environment: "simulation",
        }),
      );
      assert.equal(second.settled, true);
      assert.equal(second.alreadySettled, true);

      // The other pending attempt was superseded and cancelled by settlement;
      // settling it must not create a second successful payment or receipt.
      const third = await withStore((store) =>
        settleSuccessfulPayment(store, {
          orderId,
          paymentId: secondPaymentId,
          providerRef: "SIM-TEST-2",
          environment: "simulation",
        }),
      );
      assert.equal(third.settled, false);
      assert.match(third.reason ?? "", /no longer pending/i);

      await withStore(async (store) => {
        const order = await store.get("orders", orderId);
        assert.equal(order?.status, "paid");
        assert.equal(order?.payment_status, "successful");
        assert.equal(order?.payment_environment, "simulation");

        const successful = (await store.all("payments")).filter(
          (row) => row.order_id === orderId && row.status === "successful",
        );
        assert.equal(successful.length, 1);
        assert.equal(successful[0].id, paymentId);

        const secondPayment = await store.get("payments", secondPaymentId);
        assert.equal(secondPayment?.status, "cancelled");

        const receipts = (await store.all("transaction_receipts")).filter(
          (row) => row.order_id === orderId,
        );
        assert.equal(receipts.length, 1);
        assert.equal(receipts[0].environment, "simulation");
      });
    },
    { PAYMENT_SIMULATION_MODE: "true" },
  );
});

test("live settlement rejects simulated orders", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { settleSuccessfulPayment } = await import("../src/lib/services/orders");

    let orderId = "";
    let paymentId = "";
    await withStore(async (store) => {
      const fixture = await createPendingOrderFixture(store, {
        method: "ckb",
        environment: "simulation",
      });
      orderId = fixture.orderId;
      paymentId = fixture.paymentId;
    });

    await assert.rejects(
      () =>
        withStore((store) =>
          settleSuccessfulPayment(store, {
            orderId,
            paymentId,
            providerRef: "0x" + "a".repeat(64),
            environment: "production",
          }),
        ),
      /live payment cannot settle a simulated order/i,
    );
  });
});

test("live settlement prevents duplicate payment processing", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    const { settleSuccessfulPayment } = await import("../src/lib/services/orders");

    let orderId = "";
    let paymentId = "";
    let secondPaymentId = "";
    await withStore(async (store) => {
      const fixture = await createPendingOrderFixture(store, {
        method: "mpesa",
        environment: "production",
        withSecondPayment: true,
      });
      orderId = fixture.orderId;
      paymentId = fixture.paymentId;
      secondPaymentId = fixture.secondPaymentId!;
    });

    const first = await withStore((store) =>
      settleSuccessfulPayment(store, {
        orderId,
        paymentId,
        providerRef: "MPESA-REF-1",
        environment: "production",
      }),
    );
    assert.equal(first.settled, true);

    const second = await withStore((store) =>
      settleSuccessfulPayment(store, {
        orderId,
        paymentId,
        providerRef: "MPESA-REF-1",
        environment: "production",
      }),
    );
    assert.equal(second.settled, true);
    assert.equal(second.alreadySettled, true);

    const other = await withStore((store) =>
      settleSuccessfulPayment(store, {
        orderId,
        paymentId: secondPaymentId,
        providerRef: "MPESA-REF-2",
        environment: "production",
      }),
    );
    assert.equal(other.settled, false);
    assert.match(other.reason ?? "", /no longer pending/i);

    await withStore(async (store) => {
      const successful = (await store.all("payments")).filter(
        (row) => row.order_id === orderId && row.status === "successful",
      );
      assert.equal(successful.length, 1);
      const receipts = (await store.all("transaction_receipts")).filter(
        (row) => row.order_id === orderId,
      );
      assert.equal(receipts.length, 1);
      const pendingOther = await store.get("payments", secondPaymentId);
      assert.equal(pendingOther?.status, "cancelled");
    });
  });
});

test("M-Pesa callbacks require configuration, the shared secret and an allowed IP", async () => {
  const { processMpesaCallback } = await import("../src/lib/services/payments");
  const malformedPayload = { notAValidCallback: true };

  await withEnv({ MPESA_CALLBACK_SECRET: undefined, MPESA_CALLBACK_ALLOWED_IPS: undefined }, async () => {
    const result = await processMpesaCallback("anything", malformedPayload);
    assert.equal(result.httpStatus, 503);
  });

  await withEnv(
    { MPESA_CALLBACK_SECRET: "callback-secret-at-least-24-chars", MPESA_CALLBACK_ALLOWED_IPS: undefined },
    async () => {
      const missing = await processMpesaCallback(null, malformedPayload);
      assert.equal(missing.httpStatus, 401);
      const wrong = await processMpesaCallback("wrong-token", malformedPayload);
      assert.equal(wrong.httpStatus, 401);
      const validToken = await processMpesaCallback(
        "callback-secret-at-least-24-chars",
        malformedPayload,
      );
      assert.equal(validToken.httpStatus, 400);
    },
  );

  await withEnv(
    {
      MPESA_CALLBACK_SECRET: "callback-secret-at-least-24-chars",
      MPESA_CALLBACK_ALLOWED_IPS: "196.201.214.200",
    },
    async () => {
      const deniedIp = await processMpesaCallback(
        "callback-secret-at-least-24-chars",
        malformedPayload,
        { ip: "203.0.113.9" },
      );
      assert.equal(deniedIp.httpStatus, 401);
      const allowedIp = await processMpesaCallback(
        "callback-secret-at-least-24-chars",
        malformedPayload,
        { ip: "196.201.214.200" },
      );
      assert.equal(allowedIp.httpStatus, 400);
    },
  );
});
