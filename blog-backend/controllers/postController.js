import Post from '../models/Post.js';

function estimateReadTime(content, readTime) {
  if (readTime && readTime > 0) {
    return readTime;
  }

  const wordCount = (content || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

export const getMyPosts = async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Not authenticated' });
    }

    const posts = await Post.find({ author: userId }).sort({ createdAt: -1 });
    res.status(200).json({ posts });
  } catch (error) {
    console.error('Get my posts error:', error);
    res.status(500).json({ message: 'Server error fetching posts' });
  }
};

export const createPost = async (req, res) => {
  try {
    const userId = req.headers['x-user-id'];

    if (!userId) {
      return res.status(401).json({ message: 'Not authenticated' });
    }

    const { title, content, excerpt, category, tags, readTime } = req.body;

    if (!title || !content || !category) {
      return res.status(400).json({
        message: 'Title, content, and category are required',
      });
    }

    const post = new Post({
      title,
      content,
      excerpt: excerpt || content.slice(0, 160),
      category,
      tags: Array.isArray(tags) ? tags : [],
      readTime: estimateReadTime(content, readTime),
      author: userId,
    });

    await post.save();

    res.status(201).json({ post });
  } catch (error) {
    console.error('Create post error:', error);
    res.status(500).json({ message: 'Server error creating post' });
  }
};
