import { expect, it } from "vitest";
import { isAwaitingVerification } from "./orderVerification";

it("esclude gli ordini verificati dalle attese e gestisce gli ordini storici", () => {
  expect(isAwaitingVerification({ status: "in_attesa", verificato_conferma: true })).toBe(false);
  expect(isAwaitingVerification({ status: "in_attesa" })).toBe(true);
  expect(isAwaitingVerification({ status: "in_attesa", verificato_conferma: false })).toBe(true);
  expect(isAwaitingVerification({ status: "spedito", verificato_conferma: false })).toBe(false);
});
