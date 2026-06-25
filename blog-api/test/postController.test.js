import { test } from "node:test";
import assert from "node:assert/strict";

import { createPost, getPosts } from "../src/controllers/postController.js";
import { estimateReadTime } from "../src/utils/readTime.js";

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("estimateReadTime never returns less than 1", () => {
  assert.equal(estimateReadTime(""), 1);
  assert.equal(estimateReadTime("one two three"), 1);
});

test("estimateReadTime scales with word count (~200 wpm)", () => {
  const text = Array.from({ length: 400 }, () => "word").join(" ");
  assert.equal(estimateReadTime(text), 2);
});

test("getPosts rejects unauthenticated requests", async () => {
  const req = { headers: {} };
  const res = mockRes();
  await getPosts(req, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, "Not authenticated");
});

test("createPost rejects unauthenticated requests", async () => {
  const req = { headers: {}, body: {} };
  const res = mockRes();
  await createPost(req, res);
  assert.equal(res.statusCode, 401);
});

test("createPost validates required fields", async () => {
  const req = {
    headers: { "x-user-id": "user-123" },
    body: { title: "Hello" },
  };
  const res = mockRes();
  await createPost(req, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /required/i);
});
