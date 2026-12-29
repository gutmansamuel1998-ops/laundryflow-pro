import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pageTitleFor } from "./routeA11y.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("each screen gets its own title", () => {
  assert.equal(pageTitleFor("/"), "Home – LaundryFlow Pro");
  assert.equal(pageTitleFor("/SettingsCare"), "Settings & Care – LaundryFlow Pro");
  assert.equal(pageTitleFor("/ShoppingList"), "Shopping List – LaundryFlow Pro");
});

test("large-text layout rules are present", () => {
  const css = read("../index.css");
  assert.match(css, /\.step-tracker__list/);
  assert.match(css, /html\[data-tight\]/);
  assert.match(css, /scroll-padding-bottom/);
  assert.match(read("../Layout.jsx"), /data-tight/);
  assert.match(read("../pages/Session.jsx"), /step-tracker__item/);
});
