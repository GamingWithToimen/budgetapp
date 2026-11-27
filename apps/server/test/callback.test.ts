import request from "supertest";
import { describe, expect, test } from "vitest";
import { callbackPort, createCallbackForwarder } from "../src/callback";

describe("https-ingang voor de bank-callback", () => {
  const app = createCallbackForwarder("http://localhost:5174");

  test("stuurt /api/callback met query door naar de app", async () => {
    const res = await request(app).get("/api/callback?code=abc&state=s-1");
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("http://localhost:5174/api/callback?code=abc&state=s-1");
  });

  test("stuurt ook een foutmelding van de bank door", async () => {
    const res = await request(app).get("/api/callback?error=access_denied&state=s");
    expect(res.headers.location).toBe("http://localhost:5174/api/callback?error=access_denied&state=s");
  });

  test("andere paden geven 404", async () => {
    expect((await request(app).get("/api/sync")).status).toBe(404);
    expect((await request(app).post("/api/callback")).status).toBe(404);
  });

  test("weigert een vreemde Host-header", async () => {
    expect((await request(app).get("/api/callback?code=a").set("Host", "evil.example")).status).toBe(403);
  });
});

describe("callbackPort", () => {
  test("https op localhost met poort geeft de poort", () => {
    expect(callbackPort("https://localhost:5175/api/callback")).toBe(5175);
  });
  test("http of andere host geeft null", () => {
    expect(callbackPort("http://localhost:5174/api/callback")).toBeNull();
    expect(callbackPort("https://example.com/api/callback")).toBeNull();
    expect(callbackPort("niet-een-url")).toBeNull();
  });
});
