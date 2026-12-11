import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowUpLeft,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Hash,
  ListFilter,
  MessageSquare,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { BlogPost, Product, ThemeConfig } from '../types';
import {
  formatJalaliDateTime,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import { SafeImage } from './SafeImage';
import { getProductHref } from '../utils/urlRouter';

function normalizePersianSearch(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\[\[product:[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/[يیى]/g, 'ی')
    .replace(/[كک]/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ةۀ]/g, 'ه')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u200c\u200f\u0640\-_،,؛;.:()«»"'!?؟/\\|+]+/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

interface BlogViewProps {
  config: ThemeConfig;
  posts: BlogPost[];
  products: Product[];
  initialPostId?: string | null;
  onSelectPost?: (postId: string | null) => void;
  onSelectProduct: (product: Product) => void;
  onBrowseShop: () => void;
}

export const BlogView: React.FC<BlogViewProps> = ({
  config,
  posts,
  products,
  initialPostId = null,
  onSelectPost,
  onSelectProduct,
  onBrowseShop,
}) => {
  const [activePostId, setActivePostId] = useState<string | null>(initialPostId);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  // Comment state for Single Article view
  const [commentName, setCommentName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [submittedComments, setSubmittedComments] = useState<
    Record<string, { name: string; date: string; text: string }[]>
  >({
    'blog-1': [
      {
        name: 'مهرداد کاظمی',
        date: '۲ روز پیش',
        text: 'مقایسه جدول مشخصات شیائومی 12T و گلکسی A73 خیلی دقیق و کاربردی بود. ممنون از تیم تحریریه وروسایل.',
      },
    ],
  });

  useEffect(() => {
    setActivePostId(initialPostId);
  }, [initialPostId]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(posts.map((p) => p.category)));
    return ['all', ...unique];
  }, [posts]);

  const indexedPosts = useMemo(() => {
    return posts.map((post) => {
      const titleNorm = normalizePersianSearch(post.title);
      const keywordsNorm = normalizePersianSearch(
        [post.category, ...post.seoKeywords].join(' ')
      );
      const excerptNorm = normalizePersianSearch(post.excerpt);
      const bodyNorm = normalizePersianSearch(
        [
          post.content,
          post.conclusion,
          post.quote?.text || '',
          ...post.sections.flatMap((s) => [
            s.heading,
            s.body,
            ...(s.bullets || []),
            ...(s.specTable
              ? [
                  s.specTable.title,
                  ...s.specTable.rows.flatMap((r) => [r.label, r.value]),
                ]
              : []),
          ]),
          ...post.faqs.flatMap((f) => [f.q, f.a]),
        ].join(' ')
      );
      const fullNorm = `${titleNorm} ${keywordsNorm} ${excerptNorm} ${bodyNorm}`;
      const compactFull = fullNorm.replace(/\s+/g, '');
      return { post, titleNorm, keywordsNorm, excerptNorm, fullNorm, compactFull };
    });
  }, [posts]);

  const normalizedQuery = useMemo(
    () => normalizePersianSearch(searchQuery),
    [searchQuery]
  );
  const isSearching = normalizedQuery.length > 0;

  const filteredPosts = useMemo(() => {
    const tokens = normalizedQuery ? normalizedQuery.split(' ').filter(Boolean) : [];
    const compactQuery = normalizedQuery.replace(/\s+/g, '');

    const scored: { post: BlogPost; score: number }[] = [];

    for (const item of indexedPosts) {
      const matchesCat =
        isSearching ||
        selectedCategory === 'all' ||
        item.post.category === selectedCategory;
      if (!matchesCat) continue;

      if (tokens.length === 0) {
        scored.push({ post: item.post, score: 0 });
        continue;
      }

      const allTokensMatch = tokens.every(
        (tok) => item.fullNorm.includes(tok) || item.compactFull.includes(tok)
      );
      const compactPhraseMatch =
        compactQuery.length >= 2 && item.compactFull.includes(compactQuery);

      if (!allTokensMatch && !compactPhraseMatch) continue;

      let score = 1;
      if (item.titleNorm.includes(normalizedQuery)) score += 100;
      else if (tokens.every((tok) => item.titleNorm.includes(tok))) score += 70;
      if (tokens.every((tok) => item.keywordsNorm.includes(tok))) score += 45;
      if (tokens.some((tok) => item.titleNorm.includes(tok))) score += 20;
      if (tokens.some((tok) => item.excerptNorm.includes(tok))) score += 10;

      scored.push({ post: item.post, score });
    }

    if (isSearching) {
      scored.sort((a, b) => b.score - a.score);
    }

    return scored.map((s) => s.post);
  }, [indexedPosts, selectedCategory, normalizedQuery, isSearching]);

  const activePost = useMemo(
    () => posts.find((p) => p.id === activePostId) ?? null,
    [posts, activePostId]
  );

  const productsById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  const renderInlineText = (rawText: string): React.ReactNode => {
    const text = rawText || '';
    if (!text.includes('[[product:')) return text;
    const nodes: React.ReactNode[] = [];
    const regex = /\[\[product:([^|\]]+)\|([^\]]+)\]\]/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let tokenIdx = 0;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index));
      }
      const prodId = match[1].trim();
      const anchorText = match[2].trim();
      const linkedProduct = productsById.get(prodId);
      if (linkedProduct) {
        nodes.push(
          <a
            key={`inline-prod-${prodId}-${tokenIdx++}`}
            href={getProductHref(linkedProduct)}
            onClick={(e) => {
              e.preventDefault();
              onSelectProduct(linkedProduct);
            }}
            className="font-extrabold text-[#5B21B6] underline decoration-[#C4B5FD] decoration-2 underline-offset-4 hover:text-[#0D9488] hover:decoration-[#0D9488] transition-colors"
            title={`مشاهده مشخصات و قیمت ${linkedProduct.title}`}
          >
            {anchorText}
          </a>
        );
      } else {
        nodes.push(anchorText);
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }
    return nodes;
  };

  const renderRichParagraphs = (rawText: string, className: string) => {
    const paragraphs = (rawText || '')
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return (
      <div className="space-y-4">
        {paragraphs.map((para, idx) => (
          <p key={idx} className={className}>
            {renderInlineText(para)}
          </p>
        ))}
      </div>
    );
  };

  const handleOpenArticle = (postId: string) => {
    setActivePostId(postId);
    onSelectPost?.(postId);
    setOpenFaqIdx(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToMagazine = () => {
    setActivePostId(null);
    onSelectPost?.(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleShareArticle = () => {
    try {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePost || !commentName.trim() || !commentText.trim()) return;
    setSubmittedComments((prev) => ({
      ...prev,
      [activePost.id]: [
        {
          name: commentName.trim(),
          date: formatJalaliDateTime(new Date()),
          text: commentText.trim(),
        },
        ...(prev[activePost.id] ?? []),
      ],
    }));
    setCommentName('');
    setCommentText('');
  };

  // ============================================================================
  // VIEW 1: SINGLE ARTICLE READER (slothUI Dribbble Editorial Architecture)
  // ============================================================================
  if (activePost) {
    const relatedProducts = products.filter((p) =>
      activePost.relatedProductIds.includes(p.id)
    );
    const readNextPosts = posts.filter((p) => p.id !== activePost.id).slice(0, 3);
    const articleComments = submittedComments[activePost.id] ?? [];

    return (
      <div className="bg-[#FAF9F6] pb-24 md:pb-16 overflow-x-hidden">
        {/* Top Breadcrumb & Back Bar */}
        <div className="border-b border-[#E8E6F2] bg-white/80 backdrop-blur-md">
          <div className="mx-auto max-w-6xl px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3 text-xs">
            <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-slate-500">
              <button
                type="button"
                onClick={handleBackToMagazine}
                className="font-bold text-[#6D28D9] hover:underline flex items-center gap-1"
              >
                <span>مجله تخصصی {config.storeName}</span>
              </button>
              <span>/</span>
              <span className="text-slate-600 font-medium">{activePost.category}</span>
              <span className="hidden sm:inline">/</span>
              <span className="hidden sm:inline text-slate-900 font-bold truncate max-w-xs">
                {activePost.title}
              </span>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShareArticle}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white hover:bg-[#F5F3FF] px-3.5 py-1.5 text-xs font-bold text-slate-700 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 text-[#6D28D9]" />
                <span>{copiedLink ? 'لینک مقاله کپی شد' : 'اشتراک‌گذاری'}</span>
              </button>
              <button
                type="button"
                onClick={handleBackToMagazine}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1E1B4B] hover:bg-[#312E81] text-white px-4 py-1.5 text-xs font-bold transition-colors"
              >
                <span>بازگشت به همه مقالات</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Centered Editorial Article Header (slothUI Dribbble Shot Style) */}
        <header className="mx-auto max-w-4xl px-4 pt-10 pb-8 sm:px-6 text-center">
          {/* Enhanced Publication & Reading Badge Bar */}
          <div className="inline-flex flex-wrap items-center justify-center gap-2 sm:gap-3 rounded-full bg-white/90 backdrop-blur-md border border-[#E2E8F0] px-4 sm:px-5 py-2 text-xs font-extrabold text-[#1E1B4B] shadow-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE] text-[#5B21B6] px-3 py-1 font-black">
              <Calendar className="w-3.5 h-3.5 text-[#6D28D9]" />
              <span>انتشار: {activePost.date}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE]/60 px-3 py-1 font-black">
              <Clock className="w-3.5 h-3.5 text-[#7C3AED]" />
              <span>{activePost.readingTime}</span>
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#CCFBF1] text-[#0F766E] px-3 py-1 font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>تحریریه تخصصی {config.storeName}</span>
            </span>
          </div>

          <h1 className="mt-5 text-2xl sm:text-4xl lg:text-[40px] font-black text-[#141229] leading-[1.35] [text-wrap:balance]">
            {activePost.title}
          </h1>

          <p className="mt-4 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
            {activePost.excerpt}
          </p>

          {/* Pastel SEO Keyword Pills (slothUI Style) */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {activePost.seoKeywords.map((kw, idx) => {
              const badgeTones = [
                'bg-[#EDE9FE] text-[#5B21B6] border-[#DDD6FE]',
                'bg-[#FCE7F3] text-[#9D174D] border-[#FBCFE8]',
                'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
                'bg-[#CCFBF1] text-[#115E59] border-[#99F6E4]',
                'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
              ];
              return (
                <span
                  key={kw}
                  className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-1 text-xs font-bold ${
                    badgeTones[idx % badgeTones.length]
                  }`}
                >
                  <Hash className="w-3 h-3 opacity-70" />
                  {kw}
                </span>
              );
            })}
          </div>

          {/* Wide Rounded Hero Cover Visual */}
          <div className="mt-8 rounded-[32px] overflow-hidden bg-white p-3 shadow-[0_22px_50px_-18px_rgba(30,27,75,0.12)] border border-[#E8E6F2]">
            <div className="aspect-[16/8] sm:aspect-[21/9] rounded-[24px] overflow-hidden relative">
              <SafeImage
                src={activePost.visualKey}
                alt={activePost.title}
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </header>

        {/* 2-Column Sticky Reading Layout */}
        <div className="mx-auto max-w-6xl px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Right Main Article Column (Col-Span-8) */}
          <article className="lg:col-span-8 space-y-8 bg-white rounded-[32px] border border-[#E8E6F2] p-6 sm:p-10 shadow-xs">
            {/* Lead Introduction Box */}
            <div className="space-y-3 border-b border-slate-100 pb-6">
              <div className="inline-flex items-center gap-2 text-xs font-black text-[#6D28D9]">
                <BookOpen className="w-4 h-4" />
                <span>مقدمه و بررسی تخصصی</span>
              </div>
              {renderRichParagraphs(
                activePost.content,
                'text-sm sm:text-base leading-8 text-slate-700 font-medium'
              )}
            </div>

            {/* Structured Sections + Comparison Tables */}
            {activePost.sections.map((sec) => (
              <section
                key={sec.id}
                id={sec.id}
                className="scroll-mt-28 space-y-4 pt-2"
              >
                <h2 className="text-lg sm:text-2xl font-black text-[#141229] leading-snug flex items-center gap-2.5">
                  <span className="w-2 h-6 rounded-full bg-gradient-to-b from-[#6D28D9] to-[#0D9488] shrink-0" />
                  <span>{sec.heading}</span>
                </h2>

                {renderRichParagraphs(
                  sec.body,
                  'text-sm sm:text-[15px] leading-8 text-slate-600'
                )}

                {sec.bullets && sec.bullets.length > 0 && (
                  <ul className="space-y-2.5 rounded-2xl bg-[#FAF9FF] border border-[#EDE9FE] p-4 sm:p-5">
                    {sec.bullets.map((bullet, bIdx) => (
                      <li
                        key={`${sec.id}-b-${bIdx}`}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed font-medium"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0 mt-1" />
                        <span>{renderInlineText(bullet)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {sec.specTable && (
                  <div className="mt-4 overflow-hidden rounded-2xl border border-[#E2E8F0] shadow-2xs">
                    <div className="bg-gradient-to-l from-[#312E81] to-[#4C1D95] px-4 py-3 text-xs sm:text-sm font-extrabold text-white flex items-center justify-between">
                      <span>{sec.specTable.title}</span>
                      <span className="text-[11px] text-[#A7F3D0] font-medium">
                        بررسی تخصصی {config.storeName}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-200/80 bg-white">
                      {sec.specTable.rows.map((row, rIdx) => (
                        <div
                          key={row.label}
                          className={`grid grid-cols-1 sm:grid-cols-12 gap-2 px-4 py-3 text-xs sm:text-sm ${
                            rIdx % 2 === 0 ? 'bg-white' : 'bg-[#FAF9F6]'
                          }`}
                        >
                          <div className="sm:col-span-4 font-extrabold text-[#1E1B4B]">
                            {row.label}
                          </div>
                          <div className="sm:col-span-8 text-slate-700 font-medium">
                            {renderInlineText(row.value)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            ))}

            {/* slothUI-Style Highlighted Quote Card */}
            <blockquote className="rounded-3xl bg-gradient-to-l from-[#FAF5FF] via-[#F5F3FF] to-[#F0FDFA] border-r-4 border-[#6D28D9] p-6 sm:p-7 shadow-2xs">
              <p className="text-sm sm:text-base font-extrabold text-[#1E1B4B] leading-8">
                «{activePost.quote.text}»
              </p>
              <footer className="mt-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#6D28D9] text-white flex items-center justify-center font-black text-xs">
                  VRV
                </div>
                <div>
                  <div className="text-xs font-black text-[#1E1B4B]">
                    {activePost.quote.author}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {activePost.quote.role}
                  </div>
                </div>
              </footer>
            </blockquote>

            {/* slothUI-Style Soft Lavender Conclusion Box */}
            <div className="rounded-3xl bg-[#EEF2FF] border border-[#C7D2FE] p-6 sm:p-7 space-y-3">
              <div className="flex items-center gap-2 text-base font-black text-[#1E1B4B]">
                <span className="w-7 h-7 rounded-full bg-[#4F46E5] text-white flex items-center justify-center">
                  <Check className="w-4 h-4" />
                </span>
                <span>جمع‌بندی و توصیه نهایی خرید</span>
              </div>
              {renderRichParagraphs(
                activePost.conclusion,
                'text-xs sm:text-sm leading-7 text-slate-700 font-medium'
              )}
            </div>

            {/* Article-Specific SEO FAQs */}
            {activePost.faqs.length > 0 && (
              <div className="space-y-3 pt-2">
                <h3 className="text-base sm:text-lg font-black text-[#141229]">
                  سوالات متداول درباره این مطلب
                </h3>
                <div className="space-y-2.5">
                  {activePost.faqs.map((faq, idx) => {
                    const isOpen = openFaqIdx === idx;
                    return (
                      <div
                        key={faq.q}
                        className="rounded-2xl border border-[#E2E8F0] bg-[#FAF9F6] p-4"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                          className="w-full flex items-center justify-between gap-3 text-right text-xs sm:text-sm font-extrabold text-[#1E1B4B]"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown
                            className={`w-4 h-4 text-[#6D28D9] transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="mt-2.5 pt-2.5 border-t border-slate-200/70 text-xs sm:text-sm text-slate-600 leading-7">
                            {renderInlineText(faq.a)}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Reader Engagement & Comments Section */}
            <div className="pt-6 border-t border-slate-200 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base sm:text-lg font-black text-[#141229] flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[#6D28D9]" />
                  <span>دیدگاه‌ها و پرسش‌های کاربران ({toPersianDigits(articleComments.length)})</span>
                </h3>
              </div>

              {articleComments.length > 0 && (
                <div className="space-y-3">
                  {articleComments.map((c, i) => (
                    <div
                      key={`${c.name}-${i}`}
                      className="rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-[#1E1B4B]">{c.name}</span>
                        <span className="text-slate-400">{c.date}</span>
                      </div>
                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
                        {c.text}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleCommentSubmit}
                className="rounded-2xl bg-[#FAF9FF] border border-[#EDE9FE] p-4 sm:p-5 space-y-3"
              >
                <p className="text-xs font-extrabold text-[#1E1B4B]">
                  دیدگاه یا سؤال خود را درباره این مقاله بنویسید
                </p>
                <input
                  type="text"
                  required
                  value={commentName}
                  onChange={(e) => setCommentName(e.target.value)}
                  placeholder="نام و نام خانوادگی شما *"
                  className="ds-input w-full px-3.5 py-2.5 text-xs sm:text-sm bg-white"
                />
                <textarea
                  rows={3}
                  required
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="دیدگاه یا سؤال تخصصی خود را وارد کنید..."
                  className="ds-input w-full px-3.5 py-2.5 text-xs sm:text-sm bg-white"
                />
                <button
                  type="submit"
                  className="ds-btn-primary px-5 py-2.5 text-xs font-bold"
                >
                  ثبت دیدگاه در مجله
                </button>
              </form>
            </div>
          </article>

          {/* Left Sticky Sidebar (Col-Span-4) */}
          <aside className="lg:col-span-4 lg:sticky lg:top-28 space-y-5">
            {/* 1. Interactive Table of Contents */}
            <div className="rounded-[28px] bg-white border border-[#E8E6F2] p-5 shadow-xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-black text-[#1E1B4B] pb-2 border-b border-slate-100">
                <ListFilter className="w-4 h-4 text-[#6D28D9]" />
                <span>فهرست سرفصل‌های مقاله</span>
              </div>
              <ul className="space-y-2">
                {activePost.sections.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className="block rounded-xl px-3 py-2 text-xs font-bold text-slate-600 hover:bg-[#F5F3FF] hover:text-[#6D28D9] transition-colors leading-relaxed"
                    >
                      {sec.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* 2. Related Store Products (Direct E-Commerce Conversion!) */}
            {relatedProducts.length > 0 && (
              <div className="rounded-[28px] bg-white border border-[#DDD6FE] p-5 shadow-xs space-y-3.5">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-black text-[#1E1B4B]">
                    <ShoppingBag className="w-4 h-4 text-[#6D28D9]" />
                    <span>کالاهای مرتبط با این مقاله</span>
                  </div>
                  <span className="text-[10.5px] font-bold text-[#0D9488]">
                    ارسال فوری سراسر کشور
                  </span>
                </div>

                <div className="space-y-3">
                  {relatedProducts.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => onSelectProduct(prod)}
                      className="group w-full rounded-2xl bg-[#FAF9F6] hover:bg-[#F5F3FF] border border-slate-200/80 hover:border-[#C4B5FD] p-2.5 flex items-center gap-3 text-right transition-all"
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden bg-white shrink-0 border border-slate-100">
                        <SafeImage
                          src={prod.image}
                          alt={prod.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-extrabold text-[#1E1B4B] group-hover:text-[#6D28D9] line-clamp-1">
                          {prod.title}
                        </p>
                        <p className="mt-1 text-xs font-black text-slate-900 tabular-nums">
                          {formatToman(prod.price)} تومان
                        </p>
                        <p className="text-[10px] font-bold text-[#0D9488] tabular-nums">
                          ضمانت اصالت و سلامت فیزیکی
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 3. Author & Editorial Trust Box (slothUI Style) */}
            <div className="rounded-[28px] bg-gradient-to-b from-white to-[#F5F3FF] border border-[#E8E6F2] p-5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#312E81] text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5 text-[#A7F3D0]" />
                </div>
                <div>
                  <p className="text-xs font-black text-[#1E1B4B]">{activePost.author}</p>
                  <p className="text-[11px] text-slate-500">{activePost.authorRole}</p>
                </div>
              </div>
              <p className="text-[11.5px] leading-6 text-slate-600">
                تمامی راهنماهای خرید در مجله {config.storeName} بر اساس تست عملی کارشناسان و بازخورد واقعی خریداران تهیه می‌شوند.
              </p>
              <div className="pt-2.5 border-t border-purple-100/80 flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#6D28D9]" />
                  <span>انتشار: {activePost.date}</span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EDE9FE] px-2.5 py-0.5 text-[#5B21B6] font-black">
                  <Clock className="w-3 h-3 text-[#7C3AED]" />
                  <span>{activePost.readingTime}</span>
                </span>
              </div>
            </div>
          </aside>
        </div>

        {/* Read Next Section to Maximize Dwell Time & SEO */}
        <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#141229]">
                مقالات پیشنهادی بعدی برای مطالعه
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                مطالب مرتبط را از دست ندهید
              </p>
            </div>
            <button
              type="button"
              onClick={handleBackToMagazine}
              className="text-xs font-extrabold text-[#6D28D9] hover:underline flex items-center gap-1"
            >
              <span>مشاهده همه مقالات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {readNextPosts.map((post) => (
              <motion.article
                key={post.id}
                whileHover={{ y: -4 }}
                onClick={() => handleOpenArticle(post.id)}
                className="cursor-pointer group rounded-[28px] bg-white border border-[#E8E6F2] hover:border-[#C4B5FD] p-4 flex flex-col justify-between shadow-xs hover:shadow-md transition-all"
              >
                <div>
                  <div className="relative aspect-[16/10] rounded-2xl overflow-hidden mb-3.5">
                    <SafeImage
                      src={post.visualKey}
                      alt={post.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="absolute top-3 right-3 rounded-full bg-white/90 backdrop-blur-xs px-3 py-1 text-[10.5px] font-extrabold text-[#1E1B4B]">
                      {post.category}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] px-1 py-1">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-600">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>{post.date}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EDE9FE] px-2.5 py-0.5 font-extrabold text-[#5B21B6]">
                      <Clock className="w-3 h-3 text-[#6D28D9]" />
                      <span>{post.readingTime}</span>
                    </span>
                  </div>
                  <h3 className="mt-1.5 px-1 text-sm font-black text-[#141229] group-hover:text-[#6D28D9] leading-relaxed line-clamp-2 transition-colors">
                    {post.title}
                  </h3>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 px-1 flex items-center justify-between text-xs font-extrabold text-[#6D28D9]">
                  <span>مطالعه کامل مقاله</span>
                  <ArrowUpLeft className="w-4 h-4 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                </div>
              </motion.article>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: MAGAZINE HUB (Dribbble QClay "BlogSpot - Best of the Week" Layout)
  // ============================================================================
  const heroMainPost = !isSearching ? (filteredPosts[0] ?? null) : null;
  const heroPickPost =
    !isSearching && filteredPosts.length > 1 ? filteredPosts[1] : null;
  const gridPosts = filteredPosts;

  return (
    <div className="bg-[#FAF9F6] pb-24 md:pb-16 overflow-x-hidden">
      {/* Magazine Editorial Header Bar */}
      <section className="mx-auto max-w-6xl px-4 pt-8 pb-6 sm:px-6">
        <div className="rounded-[34px] bg-white border border-[#E8E6F2] p-6 sm:p-9 shadow-[0_18px_45px_-20px_rgba(30,27,75,0.08)]">
          {/* Top Brand & Search Row */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#312E81] to-[#6D28D9] text-white flex items-center justify-center shadow-sm">
                <BookOpen className="w-5 h-5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl sm:text-3xl font-black text-[#141229] tracking-tight">
                    مجله تخصصی و راهنمای خرید {config.storeName}
                  </h1>
                  <span className="hidden sm:inline-flex items-center rounded-full bg-[#CCFBF1] px-2.5 py-0.5 text-[11px] font-extrabold text-[#0F766E]">
                    به‌روزرسانی هفتگی
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  نقد و بررسی تخصصی، جداول مقایسه مشخصات فنی و راهنمای انتخاب هوشمندانه کالاها
                </p>
              </div>
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (val.trim().length > 0 && selectedCategory !== 'all') {
                    setSelectedCategory('all');
                  }
                }}
                placeholder="جستجو در مقالات (مثلاً: جت فن، دوربین، یلدا، فشارسنج)..."
                aria-label="جستجو در مقالات مجله"
                className="w-full rounded-full bg-[#FAF9F6] border border-[#E2E8F0] focus:border-[#6D28D9] pr-10 pl-9 py-2.5 text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white transition-colors"
              />
              {searchQuery.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="پاک کردن جستجو"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200/80 hover:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Editorial Headline ("Best of the week" Dribbble Style) + Category Filter Pills */}
          <div className="mt-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <h2 className="text-2xl sm:text-4xl font-black text-[#141229] tracking-tight">
                  برترین‌های هفته
                </h2>
                <span className="text-xs font-bold text-[#6D28D9]">
                  ({toPersianDigits(filteredPosts.length)} مقاله تخصصی)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => {
                const active = !isSearching && selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      if (searchQuery) setSearchQuery('');
                    }}
                    className={`rounded-full px-4 py-2 text-xs font-extrabold whitespace-nowrap transition-all ${
                      active
                        ? 'bg-[#141229] text-white shadow-xs'
                        : 'bg-[#FAF9F6] text-slate-600 hover:bg-[#EDE9FE] hover:text-[#4C1D95]'
                    }`}
                  >
                    {cat === 'all' ? 'همه موضوعات' : cat}
                  </button>
                );
              })}
            </div>

            {isSearching && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] px-4 py-3 text-xs">
                <div className="flex items-center gap-2 text-[#4C1D95] font-extrabold">
                  <Search className="w-4 h-4 text-[#6D28D9]" />
                  <span>
                    {filteredPosts.length > 0
                      ? `${toPersianDigits(filteredPosts.length)} مقاله مرتبط برای «${searchQuery.trim()}» یافت شد:`
                      : `مقاله‌ای برای عبارت «${searchQuery.trim()}» یافت نشد.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-[#C4B5FD] px-3 py-1 text-[11px] font-black text-[#5B21B6] hover:bg-[#6D28D9] hover:text-white transition-colors"
                >
                  <X className="w-3 h-3" />
                  <span>پاک‌کردن جستجو</span>
                </button>
              </div>
            )}
          </div>

          {/* Dribbble BlogSpot Asymmetric Bento Hero Grid */}
          {heroMainPost && (
            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Right Large Featured Story Card (Col-Span-8) */}
              <motion.article
                whileHover={{ y: -3 }}
                onClick={() => handleOpenArticle(heroMainPost.id)}
                className="lg:col-span-8 cursor-pointer group relative rounded-[30px] overflow-hidden min-h-[340px] sm:min-h-[390px] p-6 sm:p-8 flex flex-col justify-between border border-[#E2E8F0] shadow-md"
              >
                <SafeImage
                  src={heroMainPost.visualKey}
                  alt={heroMainPost.title}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#141229]/90 via-[#141229]/30 to-transparent" />

                {/* Top Floating Pills (Date + Category + Reading Time) */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md px-3.5 py-1 text-xs font-black text-[#141229] shadow-sm">
                      <Calendar className="w-3.5 h-3.5 text-[#6D28D9]" />
                      <span>{heroMainPost.date}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#141229]/80 backdrop-blur-md text-white border border-white/25 px-3.5 py-1 text-xs font-bold shadow-xs">
                      <Tag className="w-3 h-3 text-[#A7F3D0]" />
                      <span>{heroMainPost.category}</span>
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE]/95 backdrop-blur-md border border-white/40 px-3.5 py-1 text-xs font-black text-[#5B21B6] shadow-sm">
                    <Clock className="w-3.5 h-3.5 text-[#7C3AED]" />
                    <span>{heroMainPost.readingTime}</span>
                  </span>
                </div>

                {/* Bottom Floating Glass Editorial Title Card + Diagonal Arrow Circle */}
                <div className="relative z-10 flex items-end justify-between gap-4 mt-12">
                  <div className="max-w-xl rounded-[24px] bg-white/95 backdrop-blur-xl p-5 sm:p-6 shadow-lg border border-white">
                    <span className="text-[11px] font-extrabold text-[#6D28D9]">
                      • گزارش ویژه و راهنمای خرید
                    </span>
                    <h3 className="mt-1.5 text-lg sm:text-2xl font-black text-[#141229] group-hover:text-[#6D28D9] leading-snug transition-colors">
                      {heroMainPost.title}
                    </h3>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {heroMainPost.excerpt}
                    </p>
                  </div>

                  <span className="w-12 h-12 rounded-full bg-white text-[#141229] group-hover:bg-[#6D28D9] group-hover:text-white flex items-center justify-center shadow-lg shrink-0 transition-colors">
                    <ArrowUpLeft className="w-5 h-5" />
                  </span>
                </div>
              </motion.article>

              {/* Left Column Stack: Pastel Mint Promo Card + Secondary Visual Pick (Col-Span-4) */}
              <div className="lg:col-span-4 flex flex-col gap-5 justify-between">
                {/* Top Pastel Aqua/Mint Editorial Card (Dribbble BlogSpot Match) */}
                <div className="rounded-[28px] bg-gradient-to-br from-[#CCFBF1] via-[#D5F5EE] to-[#E0F2FE] border border-[#99F6E4]/70 p-6 flex flex-col justify-between min-h-[185px]">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full border border-[#0F766E]/30 bg-white/60 px-3 py-0.5 text-[11px] font-extrabold text-[#0F766E]">
                      • خرید هوشمند
                    </span>
                    <span className="w-8 h-8 rounded-full bg-white text-[#0F766E] flex items-center justify-center font-black shadow-2xs">
                      +
                    </span>
                  </div>

                  <div className="my-3">
                    <p className="text-[11px] font-bold text-[#115E59]">
                      مزایای ویژه خرید از {config.storeName}
                    </p>
                    <h3 className="mt-1 text-base sm:text-lg font-black text-[#141229] leading-snug">
                      بررسی تخصصی قبل از خرید + پرداخت امن درگاه شاپرک
                    </h3>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#0F766E]/15">
                    <button
                      type="button"
                      onClick={onBrowseShop}
                      className="text-xs font-black text-[#0F766E] underline hover:text-[#141229] transition-colors"
                    >
                      مشاهده کالاهای فروشگاه ←
                    </button>
                    <span className="text-[11px] font-bold text-slate-600">تضمین اصالت</span>
                  </div>
                </div>

                {/* Bottom Secondary Pick Card with Floating Pill CTA */}
                {heroPickPost && (
                  <motion.article
                    whileHover={{ y: -3 }}
                    onClick={() => handleOpenArticle(heroPickPost.id)}
                    className="cursor-pointer group relative rounded-[28px] overflow-hidden flex-1 min-h-[185px] p-5 flex flex-col justify-between border border-[#E2E8F0]"
                  >
                    <SafeImage
                      src={heroPickPost.visualKey}
                      alt={heroPickPost.title}
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1E1B4B]/85 via-[#1E1B4B]/25 to-transparent" />

                    <div className="relative z-10 flex justify-between items-center gap-2">
                      <span className="rounded-full bg-white/95 backdrop-blur-xs px-3 py-1 text-[11px] font-extrabold text-[#1E1B4B]">
                        {heroPickPost.category}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1E1B4B]/80 backdrop-blur-xs text-white border border-white/20 px-2.5 py-1 text-[10.5px] font-bold">
                        <Clock className="w-3 h-3 text-[#A7F3D0]" />
                        <span>{heroPickPost.readingTime}</span>
                      </span>
                    </div>

                    <div className="relative z-10 space-y-2.5 mt-6">
                      <h4 className="text-sm font-black text-white line-clamp-2 leading-relaxed">
                        {heroPickPost.title}
                      </h4>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#141229] group-hover:bg-[#A7F3D0] px-4 py-1.5 text-xs font-black shadow-md transition-colors">
                        <span>مطالعه این راهنما</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </motion.article>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* All SEO Articles Editorial Grid */}
      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-[#141229]">
              {isSearching
                ? `نتایج جستجو در مجله (${toPersianDigits(gridPosts.length)} مورد)`
                : 'آرشیو مقالات و راهنماهای تخصصی خرید'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              روی هر مقاله کلیک کنید تا جدول مقایسه، مشخصات کامل و سوالات متداول آن را مطالعه نمایید
            </p>
          </div>
        </div>

        {gridPosts.length === 0 ? (
          <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-8 sm:p-10 text-center space-y-4 shadow-xs">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center">
              <Search className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-black text-[#141229]">
                مقاله‌ای با عبارت «{searchQuery.trim()}» پیدا نشد
              </h3>
              <p className="text-xs sm:text-sm text-slate-500">
                می‌توانید یکی از موضوعات پرجستجوی زیر را انتخاب کنید یا همه مقالات را ببینید:
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {['جت فن', 'دوربین V380', 'دریل', 'یلدا', 'فشارسنج', 'کارواش', 'هیتر', 'ماساژور'].map(
                (term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearchQuery(term)}
                    className="rounded-full bg-[#FAF9F6] border border-[#E2E8F0] hover:border-[#6D28D9] hover:bg-[#EDE9FE] px-3.5 py-1.5 text-xs font-extrabold text-[#1E1B4B] transition-colors"
                  >
                    {term}
                  </button>
                )
              )}
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="rounded-full bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-5 py-2.5 text-xs font-black shadow-sm transition-colors"
              >
                نمایش همه {toPersianDigits(posts.length)} مقاله مجله
              </button>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {gridPosts.map((post, idx) => {
            const cardPastelTop = [
              'from-[#EDE9FE]/50 to-white',
              'from-[#CCFBF1]/50 to-white',
              'from-[#FEF3C7]/50 to-white',
              'from-[#E0F2FE]/50 to-white',
              'from-[#FCE7F3]/50 to-white',
            ][idx % 5];

            return (
              <motion.article
                key={post.id}
                whileHover={{ y: -5 }}
                onClick={() => handleOpenArticle(post.id)}
                className={`cursor-pointer group rounded-[30px] bg-gradient-to-b ${cardPastelTop} bg-white border border-[#E8E6F2] hover:border-[#C4B5FD] p-5 flex flex-col justify-between shadow-xs hover:shadow-[0_20px_40px_-15px_rgba(109,40,217,0.14)] transition-all`}
              >
                <div>
                  {/* Image Container with Diagonal Arrow Button and Top Pills */}
                  <div className="relative aspect-[16/10] rounded-[22px] overflow-hidden bg-white shadow-2xs">
                    <SafeImage
                      src={post.visualKey}
                      alt={post.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="absolute top-3 right-3 rounded-full bg-white/95 backdrop-blur-xs px-3 py-1 text-[11px] font-extrabold text-[#1E1B4B] shadow-2xs border border-white/60">
                      {post.category}
                    </span>
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#141229]/80 backdrop-blur-xs text-white px-2.5 py-1 text-[10.5px] font-black border border-white/20 shadow-xs">
                      <Clock className="w-3 h-3 text-[#A7F3D0]" />
                      <span>{post.readingTime}</span>
                    </span>
                    <span className="absolute bottom-3 left-3 w-9 h-9 rounded-full bg-white/95 text-[#141229] group-hover:bg-[#6D28D9] group-hover:text-white flex items-center justify-center shadow-md transition-colors">
                      <ArrowUpLeft className="w-4 h-4" />
                    </span>
                  </div>

                  {/* Meta Info Bar with Date & Editorial Badge */}
                  <div className="mt-3.5 flex items-center justify-between text-xs px-1">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 border border-slate-200/60 px-3 py-1 font-bold text-slate-700">
                      <Calendar className="w-3.5 h-3.5 text-[#6D28D9]" />
                      <span>{post.date}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0D9488]">
                      <Sparkles className="w-3 h-3 text-[#0D9488]" />
                      <span>تحلیل تخصصی</span>
                    </span>
                  </div>

                  {/* Title & Excerpt */}
                  <h3 className="mt-2 px-1 text-base font-black text-[#141229] group-hover:text-[#6D28D9] leading-relaxed transition-colors">
                    {post.title}
                  </h3>
                  <p className="mt-2 px-1 text-xs text-slate-600 leading-6 line-clamp-3">
                    {post.excerpt}
                  </p>
                </div>

                {/* SEO Keywords & Read CTA */}
                <div className="mt-5 pt-3.5 border-t border-slate-200/70 px-1 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {post.seoKeywords.slice(0, 2).map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600"
                      >
                        <Tag className="w-2.5 h-2.5 text-[#6D28D9]" />
                        {kw}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#1E1B4B] group-hover:text-[#6D28D9] transition-colors">
                      ورود به صفحه مقاله و جدول مقایسه
                    </span>
                    <ArrowLeft className="w-4 h-4 text-[#6D28D9] group-hover:-translate-x-1 transition-transform" />
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
        )}
      </section>

      {/* Dribbble "Be part of our Broadcast / Join Now" Inspired VIP Club Banner */}
      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
        <div className="rounded-[34px] bg-gradient-to-l from-[#1E1B4B] via-[#312E81] to-[#134E4A] text-white p-6 sm:p-10 shadow-xl relative overflow-hidden">
          <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#6D28D9]/30 blur-3xl pointer-events-none" />

          <div className="relative z-10 max-w-2xl mx-auto text-center space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/20 px-4 py-1 text-xs font-bold text-[#A7F3D0]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>باشگاه مخاطبان مجله {config.storeName}</span>
            </div>

            <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
              عضویت در خبرنامه راهنمای خرید و تخفیف‌های ویژه
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              جدیدترین مقالات مقایسه‌ای، کدهای تخفیف اختصاصی و موجودی کالاهای ترند بازار را زودتر از همه دریافت کنید.
            </p>

            {newsletterSubscribed ? (
              <div className="rounded-2xl bg-emerald-500/20 border border-emerald-400/40 p-4 text-xs sm:text-sm font-bold text-[#A7F3D0]">
                ایمیل شما با موفقیت در خبرنامه تخصصی {config.storeName} ثبت شد!
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) {
                    setNewsletterSubscribed(true);
                    setNewsletterEmail('');
                  }
                }}
                className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2.5 max-w-lg mx-auto"
              >
                <input
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="آدرس ایمیل خود را وارد کنید..."
                  className="w-full rounded-full bg-white/15 border border-white/25 px-5 py-3 text-xs sm:text-sm text-white placeholder:text-slate-300 focus:outline-none focus:border-[#A7F3D0]"
                />
                <button
                  type="submit"
                  className="w-full sm:w-auto rounded-full bg-[#A7F3D0] hover:bg-[#6EE7B7] text-[#141229] px-7 py-3 text-xs sm:text-sm font-black transition-colors shrink-0"
                >
                  عضویت رایگان
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
