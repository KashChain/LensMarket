import assert from "node:assert/strict";
import test from "node:test";
import { anchorDataContainsHash, classifyAnchorTxResponse, verifyEquipmentById } from "../src/lib/services/trust";
import { withTempStore } from "./helpers";

test("anchorDataContainsHash finds hashes embedded as UTF-8 hex and raw hex", () => {
  const hash = "ab".repeat(32);
  const utf8Hex = `0x${Buffer.from(hash, "utf8").toString("hex")}`;
  const payloadHex = `0x${Buffer.from(`LensMarket|equipment|id|${hash}`, "utf8").toString("hex")}`;

  assert.equal(anchorDataContainsHash([payloadHex], hash), true);
  assert.equal(anchorDataContainsHash(utf8Hex, `0x${hash}`), true);
  assert.equal(anchorDataContainsHash([`0x${hash}`], hash), true);
  assert.equal(anchorDataContainsHash(["0x1234"], hash), false);
  assert.equal(anchorDataContainsHash([], hash), false);
  assert.equal(anchorDataContainsHash([payloadHex], "not-a-hash"), false);
});

const sampleTx = `0x${"12".repeat(32)}`;

test("classifyAnchorTxResponse only marks a committed transaction with the hash as verified", () => {
  const base = {
    txHash: sampleTx,
    found: true,
    hashPresent: true,
    network: "testnet" as const,
    label: "equipment record hash",
    subject: "equipment record",
  };

  const committed = classifyAnchorTxResponse({ ...base, status: "committed" });
  assert.equal(committed.checked, true);
  assert.equal(committed.verified, true);

  const committedWithoutHash = classifyAnchorTxResponse({
    ...base,
    status: "committed",
    hashPresent: false,
  });
  assert.equal(committedWithoutHash.verified, false);

  const committedUnreadable = classifyAnchorTxResponse({
    ...base,
    status: "committed",
    hashPresent: null,
  });
  assert.equal(committedUnreadable.verified, null);

  for (const status of ["sent", "pending", "proposed"] as const) {
    const pending = classifyAnchorTxResponse({ ...base, status, hashPresent: null });
    assert.equal(pending.verified, null, `${status} must not verify`);
    assert.equal(pending.checked, true);
    assert.match(pending.note, /not committed/);
  }

  const rejected = classifyAnchorTxResponse({ ...base, status: "rejected", hashPresent: null });
  assert.equal(rejected.verified, false);

  const unknown = classifyAnchorTxResponse({ ...base, status: "unknown", hashPresent: null });
  assert.equal(unknown.verified, null);

  const missing = classifyAnchorTxResponse({ ...base, found: false, status: null, hashPresent: null });
  assert.equal(missing.verified, null);
  assert.notEqual(missing.verified, true);
  assert.match(missing.note, /not found/);

  const stale = classifyAnchorTxResponse({
    ...base,
    status: "committed",
    recordedStatus: "submitted",
  });
  assert.equal(stale.verified, true);
  assert.match(stale.note, /still says submitted/);
});

test("a submitted anchor is re-checked against the node when it has a transaction hash", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const record = (await store.all("equipment_records"))[0];
      assert.ok(record);

      // Submitted with a hash: verification asks the CKB node instead of trusting the stored status.
      await store.update("equipment_records", record.id, {
        anchor_status: "submitted",
        anchor_tx_hash: sampleTx,
      });
      const checked = await verifyEquipmentById(store, record.equipment_id);
      assert.notEqual(checked.recordChain.verified, true, "a stored `submitted` status must not verify by itself");
      assert.equal(checked.chainIntact, true, "off-chain integrity is still recomputed independently");

      // Submitted without a hash: cannot be looked up, must not claim success.
      await store.update("equipment_records", record.id, { anchor_tx_hash: null });
      const missing = await verifyEquipmentById(store, record.equipment_id);
      assert.equal(missing.recordChain.verified, null);
      assert.match(missing.recordChain.note, /transaction hash is missing/);
    });
  });
});

test("a confirmed anchor without a transaction hash is not reported as verified", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const record = (await store.all("equipment_records"))[0];
      assert.ok(record);
      await store.update("equipment_records", record.id, {
        anchor_status: "confirmed",
        anchor_tx_hash: null,
      });
      const result = await verifyEquipmentById(store, record.equipment_id);
      assert.equal(result.recordChain.verified, null);
      assert.match(result.recordChain.note, /no CKB transaction hash/);
    });
  });
});

test("verifyEquipmentById resolves by equipment ID, record hash and ownership event hash", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const records = await store.all("equipment_records");
      assert.ok(records.length > 0, "seeded equipment records should exist");
      const record = records[0];
      const events = (await store.all("ownership_events"))
        .filter((event) => event.equipment_record_id === record.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      assert.ok(events.length > 0, "seeded equipment should have ownership events");

      for (const query of [record.equipment_id, record.record_hash, record.id, events[0].event_hash]) {
        const result = await verifyEquipmentById(store, query);
        assert.equal(result.found, true, `expected ${query} to resolve`);
        assert.equal(result.record?.id, record.id);
        assert.equal(result.recordIntegrity.matches, true);
        assert.equal(result.chainIntact, true);
        assert.equal(result.events.length, events.length);
        for (const [index, entry] of result.events.entries()) {
          assert.equal(entry.integrity.matches, true);
          assert.equal(entry.integrity.chainLinkMatches, true);
          assert.equal(entry.integrity.recordHashMatches, true);
          assert.equal(
            entry.integrity.expectedPreviousHash,
            index === 0 ? null : events[index - 1].event_hash,
          );
        }
      }
    });
  });
});

test("verifyEquipmentById detects a tampered equipment payload", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const records = await store.all("equipment_records");
      const record = records[0];
      assert.ok(record);

      await store.update("equipment_records", record.id, {
        record_payload: { ...record.record_payload, model: "Tampered Model" },
      });

      const result = await verifyEquipmentById(store, record.equipment_id, { checkChain: false });
      assert.equal(result.found, true);
      assert.equal(result.recordIntegrity.matches, false);
      assert.equal(result.chainIntact, false);
      assert.notEqual(result.recordIntegrity.recomputedHash, record.record_hash);
    });
  });
});

test("verifyEquipmentById detects a broken ownership chain link", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const records = await store.all("equipment_records");
      const record = records[0];
      assert.ok(record);
      const event = (await store.all("ownership_events")).find((row) => row.equipment_record_id === record.id);
      assert.ok(event);

      await store.update("ownership_events", event.id, {
        payload: { ...event.payload, previous_event_hash: "0xdeadbeef" },
      });

      const result = await verifyEquipmentById(store, record.equipment_id, { checkChain: false });
      assert.equal(result.found, true);
      assert.equal(result.chainIntact, false);
      const entry = result.events.find((row) => row.event.id === event.id);
      assert.ok(entry);
      assert.equal(entry.integrity.matches, false);
      if (entry.integrity.expectedPreviousHash !== "0xdeadbeef") {
        assert.equal(entry.integrity.chainLinkMatches, false);
      }
    });
  });
});

test("an equipment record with no ownership history is not reported as intact", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const record = (await store.all("equipment_records"))[0];
      assert.ok(record);
      const events = (await store.all("ownership_events")).filter(
        (row) => row.equipment_record_id === record.id,
      );
      assert.ok(events.length > 0);
      for (const event of events) {
        await store.remove("ownership_events", event.id);
      }

      const result = await verifyEquipmentById(store, record.equipment_id, { checkChain: false });
      assert.equal(result.found, true);
      assert.equal(result.recordIntegrity.matches, true, "the record payload itself still matches");
      assert.equal(result.chainIntact, false);
      assert.equal(result.events.length, 0);
    });
  });
});

test("verifyEquipmentById returns not found for unknown queries", async () => {
  await withTempStore(async () => {
    const { withStore } = await import("../src/lib/store");
    await withStore(async (store) => {
      const result = await verifyEquipmentById(store, "LM-EQ-DOES-NOT-EXIST");
      assert.equal(result.found, false);
      assert.equal(result.chainIntact, false);
      assert.equal(result.events.length, 0);
    });
  });
});
