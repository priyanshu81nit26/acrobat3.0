# blog-api

A small, self-contained Express + Mongoose API for blog posts. It contains the
corrected version of the `createPost` / `getPosts` controller shown in the task
screenshot.

## Bugs fixed vs. the original snippet

1. **The created post was never saved.** `createPost` built `new Post({ ... })`
   but never persisted it. It now `await post.save()` and responds with
   `201 Created`.
2. **"Get my posts" wasn't scoped to the user.** `getPosts` now requires
   authentication and queries `Post.find({ author: userId })`, returning the
   caller's posts newest-first.
3. **Robust input handling.** `tags` accepts either an array or a
   comma-separated string; `excerpt` and `readTime` fall back to sensible
   derived defaults when omitted.

## Endpoints

All endpoints expect an `x-user-id` header (the authenticated user id).

| Method | Path         | Description              |
| ------ | ------------ | ------------------------ |
| GET    | `/api/posts` | List the caller's posts  |
| POST   | `/api/posts` | Create a post            |
| GET    | `/health`    | Liveness check           |

### Create a post

```bash
curl -X POST http://localhost:4000/api/posts \
  -H "Content-Type: application/json" \
  -H "x-user-id: user-123" \
  -d '{
    "title": "Hello world",
    "content": "My first post...",
    "category": "general",
    "tags": "intro,hello"
  }'
```

## Run it

```bash
cd blog-api
npm install
# Set MONGO_URI if you are not using a local MongoDB at 127.0.0.1:27017
npm start
```

## Test

The unit tests cover the auth/validation branches and the read-time helper and
do **not** require a running MongoDB:

```bash
cd blog-api
npm test
```
