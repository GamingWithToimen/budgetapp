import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// jsdom kent scrollTo niet.
window.scrollTo = () => {};

beforeEach(() => {
  vi.spyOn(navigator, "language", "get").mockReturnValue("nl-NL");
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
