import { BlogPost } from '../types';
import { NEW_PILLAR_BLOG_POSTS } from './blog/clusterNewPillars';
import { SEASONAL_BLOG_POSTS } from './blog/clusterSeasonalYalda';
import { AUTO_MOBILITY_BLOG_POSTS } from './blog/clusterAutoMobility';
import { HOME_HEALTH_BLOG_POSTS } from './blog/clusterHomeHealth';

export const INITIAL_BLOG_POSTS: BlogPost[] = [
  ...NEW_PILLAR_BLOG_POSTS,
  ...SEASONAL_BLOG_POSTS,
  ...AUTO_MOBILITY_BLOG_POSTS,
  ...HOME_HEALTH_BLOG_POSTS,
];
