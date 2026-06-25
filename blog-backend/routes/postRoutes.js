import { Router } from 'express';
import { createPost, getMyPosts } from '../controllers/postController.js';

const router = Router();

router.get('/my', getMyPosts);
router.post('/', createPost);

export default router;
