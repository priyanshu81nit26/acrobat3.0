import Post from "../models/Post.js";
import { estimateReadTime } from "../utils/readTime.js";

/**
 * GET /api/posts
 * Returns the posts that belong to the authenticated user.
 *
 * Fix: this endpoint is "get my posts", so it must be scoped to the
 * current user (author = x-user-id). It also requires authentication and
 * returns newest-first.
 */
export const getPosts = async (req, res) => {
  try {
    const userId = req.headers["x-user-id"];
    if (!userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const posts = await Post.find({ author: userId }).sort({ createdAt: -1 });

    res.status(200).json({ posts });
  } catch (error) {
    console.error("Get my posts error:", error);
    res.status(500).json({ message: "Server error fetching posts" });
  }
};

/**
 * POST /api/posts
 * Creates a new post owned by the authenticated user.
 *
 * Fixes vs. the original snippet:
 *  - The created document was never persisted. We now `await post.save()`.
 *  - Respond with 201 (Created) and the saved document.
 *  - `tags` is normalized so it accepts both an array and a comma-separated
 *    string from the client.
 *  - `excerpt` and `readTime` get sensible derived defaults when omitted.
 */
export const createPost = async (req, res) => {
  try {
    const userId = req.headers["x-user-id"];
    if (!userId) {
      return res.status(401).json({ message: "Not authenticated" });
    }

    const { title, content, excerpt, category, tags, readTime } = req.body;
    if (!title || !content || !category) {
      return res.status(400).json({
        message: "Title, content, and category are required",
      });
    }

    const normalizedTags = Array.isArray(tags)
      ? tags.map((t) => String(t).trim()).filter(Boolean)
      : typeof tags === "string"
      ? tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const post = new Post({
      title,
      content,
      excerpt: excerpt?.trim() || content.slice(0, 160),
      category,
      tags: normalizedTags,
      readTime: Number(readTime) > 0 ? Number(readTime) : estimateReadTime(content),
      author: userId,
    });

    await post.save();

    res.status(201).json({ post });
  } catch (error) {
    console.error("Create post error:", error);
    res.status(500).json({ message: "Server error creating post" });
  }
};
