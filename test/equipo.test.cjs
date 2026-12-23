// Tras pnpm build: NEMO_TEST_PORT=<puerto de Mongo local> node --test test/equipo.test.cjs
const { test } = require("node:test");
const { strict: assert } = require("node:assert");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const mongoose = require("mongoose");

test("Roles, sucursales, despachos y estado mensual", { skip: !process.env.NEMO_TEST_PORT }, async (t) => {
  const port = Number(process.env.NEMO_TEST_PORT);
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  process.env.DB_URI = `mongodb://127.0.0.1:${port}/nemo_test_${randomUUID().replaceAll("-", "")}`;
  process.env.JWT_SECRET = randomUUID();
  process.env.SLACK_ERROR_WEBHOOK = "";
  process.env.RESEND_API_KEY = "";
  const { createApp } = require("../dist/app");
  const { User } = require("../dist/models/user.model");
  const { Branch } = require("../dist/models/branch.model");
  const { Booking } = require("../dist/models/booking.model");
  const { hashPassword } = require("../dist/utils/password");
  const { server } = createApp();
  await mongoose.connect(process.env.DB_URI);
  t.after(async () => {
    server.close();
    await mongoose.disconnect();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const password = randomUUID();
  await User.create({ name: "Admin", role: "admin", email: "admin@example.test", password: hashPassword(password) });
  const [a, b] = await Branch.create([
    { name: "Samborondón", slug: "samborondon" },
    { name: "Vía a la Costa", slug: "via-a-la-costa" },
  ]);
  const tokens = {};
  async function request(role, path, status = 200, body, method = body ? "POST" : "GET") {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(role ? { Authorization: "Bearer " + tokens[role] } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    assert.equal(response.status, status, `${role} ${method} ${path} ${json.message || ""}`);
    return json;
  }
  for (const role of ["admin", "supervisor", "assistant", "dispatcher"]) {
    const email = role + "@example.test";
    if (role !== "admin") {
      const branches = role === "supervisor" ? [a.id, b.id] : [a.id];
      await request("admin", "admin/users", 201, { role, email, name: role, branches, password });
    }
    tokens[role] = (await request(null, "auth/login", 200, { email, password })).token;
  }
  assert.deepEqual((await request("supervisor", "admin/branches")).map(x => x.name).sort(), ["NEMO Guayaquil", "NEMO Samborondón"]);
  await request("supervisor", "admin/agenda?branch=" + a.id);
  await request("supervisor", "admin/agenda?branch=" + b.id);
  const booking = { branch: b.id, items: [{ name: "Servicio", unitPrice: 500 }], date: "2025-04-03",
    time: "09:30", customer: { name: "Cliente de prueba", phone: "0000000000" }, paymentMethod: "cash" };
  const booked = await request("supervisor", "admin/bookings", 201, booking);
  const edit = "admin/bookings/" + booked._id;
  for (const field of ["discount", "paymentConfirmation", "paymentMethod", "paymentAccount", "transferProofUrl"]) {
    await request("supervisor", edit, 403, { [field]: "test" }, "PATCH");
  }
  const moved = await request("supervisor", edit, 200, { time: "11:00" }, "PATCH");
  assert.equal(moved.time, "11:00");
  assert.equal(moved.total, booked.total);
  assert.equal(moved.balance, booked.balance);
  assert.equal(moved.paymentMethod, booked.paymentMethod);
  await request("supervisor", "admin/bookings", 403, { ...booking, paymentConfirmation: "confirmed" });
  await request("supervisor", "admin/expenses", 403);
  await request("supervisor", "admin/payments", 403);
  await request("assistant", "admin/agenda", 403);
  await request("assistant", "admin/finance/bank?branch=" + a.id);
  await request("assistant", "admin/finance/bank?branch=" + b.id, 403);
  await request("assistant", "admin/finance/annual", 403);
  await request("dispatcher", "admin/expenses", 403);
  await request("dispatcher", "admin/users", 403);
  await request(null, "admin/supplies", 401);
  await request("assistant", "admin/supplies", 403);
  const date = "2025-04-03";
  const supply = { date, branch: a.id, item: "Jabón", unit: "L", quantity: 1.025, recipient: "Test" };
  await request("dispatcher", "admin/supplies", 403, { ...supply, branch: b.id });
  await request("dispatcher", "admin/supplies", 400, { ...supply, quantity: -1 });
  const first = await request("dispatcher", "admin/supplies", 201, supply);
  await request("dispatcher", "admin/supplies", 201, supply);
  const report = "admin/supplies?month=2025-04";
  assert.equal((await request("admin", report)).totals[0].quantity, 2.05);
  await request("dispatcher", "admin/supplies/" + first._id + "/void", 200, {}, "PATCH");
  assert.equal((await request("dispatcher", report)).totals[0].quantity, 1.025);
  const expense = { branch: a.id, amount: 500, category: "insumos", date, description: "Prueba", paidFrom: "management" };
  await request("assistant", "admin/expenses", 403, { ...expense, branch: b.id });
  await request("assistant", "admin/expenses", 201, expense);
  await request("assistant", "admin/expenses", 201, { ...expense, category: "otros", amount: 250 });
  for (const status of ["completed", "cancelled", "pending", "confirmed"]) {
    await Booking.create({ code: randomUUID(), accessToken: randomUUID(), customer: new mongoose.Types.ObjectId(),
      branch: a.id, date, time: "09:00", startAt: new Date(date), paymentMethod: "cash", status, total: 2000 });
  }
  const monthly = await request("admin", "admin/finance/monthly?month=2025-04");
  assert.equal(monthly.directCosts.total, 500);
  assert.equal(monthly.summary.sales, 2000);
  assert.equal(monthly.summary.gross, 1500);
  assert.equal(monthly.summary.net, 1250);
  assert.equal((await request("admin", "admin/finance/annual?year=2025&branch=" + b.id)).total.sales, 0);
});
