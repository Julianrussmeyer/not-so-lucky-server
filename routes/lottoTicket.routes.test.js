import assert from "node:assert/strict";
import test from "node:test";
import router from "./lottoTicket.routes.js";
import LottoTicket from "../models/lottoTicket.model.js";
import User from "../models/user.model.js";

function post(url, body) {
  return new Promise((resolve, reject) => {
    const res = {
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        resolve({ status: this.statusCode, data });
      },
    };
    router.handle({ method: "POST", url, body, headers: {} }, res, (error) => {
      reject(error ?? new Error("Request did not match a route"));
    });
  });
}

test("guest simulation validates inputs without accessing the database", async (t) => {
  for (const [model, method] of [
    [LottoTicket.prototype, "save"],
    [LottoTicket, "create"],
    [LottoTicket, "findOne"],
    [User, "findByIdAndUpdate"],
  ]) {
    t.mock.method(model, method, () => assert.fail("Unexpected database access"));
  }

  const valid = {
    selections: [{ numbers: [1, 2, 3, 4, 5, 6] }],
    superNumber: 0,
    drawsPerWeek: 2,
    durationWeeks: 1,
  };
  const result = await post("/simulate", valid);
  assert.equal(result.status, 200);
  assert.equal(result.data.simulation.numberOfDraws, 2);
  assert.equal(result.data.simulation.ticketCost, 240);
  assert.equal(
    result.data.simulation.ticketProfit,
    result.data.simulation.ticketWin - 240,
  );

  const withExtraFields = await post("/simulate", {
    ...valid, owner: "invalid-owner", name: "x".repeat(100),
  });
  assert.equal(withExtraFields.status, 200);

  const { durationWeeks, ...withoutDuration } = valid;
  const defaultDuration = await post("/simulate", withoutDuration);
  assert.equal(defaultDuration.status, 200);
  assert.equal(defaultDuration.data.simulation.numberOfDraws, 2);

  for (const body of [
    undefined, null, {},
    { ...valid, selections: [] },
    { ...valid, selections: Array(13).fill(valid.selections[0]) },
    { ...valid, selections: [null] },
    { ...valid, selections: [{}] },
    { ...valid, selections: [{ numbers: [1, 1, 2, 3, 4, 5] }] },
    { ...valid, selections: [{ numbers: [0, 2, 3, 4, 5, 6] }] },
    { ...valid, selections: [{ numbers: [1, 2, 3, 4, 5, 50] }] },
    { ...valid, selections: [{ numbers: [1, 2, 3, 4, 5, 6.5] }] },
    { ...valid, selections: [{ numbers: null }] },
    { ...valid, superNumber: null },
    { ...valid, superNumber: 10 },
    { ...valid, drawsPerWeek: 3 },
    { ...valid, durationWeeks: 0 },
    { ...valid, durationWeeks: 5201 },
    { ...valid, durationWeeks: 1.5 },
    { ...valid, durationWeeks: "invalid" },
  ]) {
    const response = await post("/simulate", body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(typeof response.data.message, "string");
  }

  const protectedResult = await post("/example-ticket/simulate", valid);
  assert.equal(protectedResult.status, 401);
  await assert.rejects(new LottoTicket(valid).validate(), (error) => !!error.errors.owner);
});
