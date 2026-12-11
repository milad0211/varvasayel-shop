<?php
/**
 * Varvasayel (varvasayel.ir) — Official RSS 2.0 Syndication Feed for Iranian Aggregators, Pinterest & Google Discover
 * Mapped via `.htaccess` to `/feed.xml` and `/rss.xml`.
 */

declare(strict_types=1);

header('Content-Type: application/rss+xml; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=900');

$baseUrl = 'https://varvasayel.ir';
$blogSsrPath = __DIR__ . '/blog_posts_ssr.json';
$posts = [];
if (is_file($blogSsrPath)) {
    $raw = @file_get_contents($blogSsrPath);
    $dec = is_string($raw) ? json_decode($raw, true) : null;
    if (is_array($dec)) {
        $posts = $dec;
    }
}

$escXml = static fn(string $v): string => htmlspecialchars($v, ENT_XML1 | ENT_QUOTES, 'UTF-8');
$stripTokens = static fn(string $t): string => preg_replace('/\[\[product:[^|\]]+\|([^\]]+)\]\]/u', '$1', $t) ?? $t;
$lastBuildDate = gmdate(DATE_RSS);

echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/">' . "\n";
echo "  <channel>\n";
echo "    <title>مجله تخصصی و راهنمای خرید وروسایل | Varvasayel</title>\n";
echo "    <link>{$baseUrl}/blog</link>\n";
echo "    <atom:link href=\"{$baseUrl}/feed.xml\" rel=\"self\" type=\"application/rss+xml\" />\n";
echo "    <description>بررسی تخصصی، جداول مقایسه فنی و راهنمای خرید لوازم خانه و آشپزخانه، ابزار شارژی، دیجیتال، سلامت خانگی و تجهیزات خودرو در فروشگاه اینترنتی وروسایل.</description>\n";
echo "    <language>fa-ir</language>\n";
echo "    <lastBuildDate>{$lastBuildDate}</lastBuildDate>\n";
echo "    <image>\n";
echo "      <url>{$baseUrl}/assets/images/varvasayel_luxury_logo_1795549406078.jpg</url>\n";
echo "      <title>فروشگاه اینترنتی وروسایل</title>\n";
echo "      <link>{$baseUrl}/</link>\n";
echo "    </image>\n";

foreach ($posts as $post) {
    if (!is_array($post) || empty($post['slug']) || empty($post['title'])) {
        continue;
    }
    $slug = trim((string)$post['slug']);
    $link = $baseUrl . '/blog/' . rawurlencode($slug);
    $title = $stripTokens(trim((string)$post['title']));
    $excerpt = $stripTokens(trim((string)($post['excerpt'] ?? '')));
    $category = trim((string)($post['category'] ?? 'مجله وروسایل'));
    $author = trim((string)($post['author'] ?? 'تحریریه تخصصی وروسایل'));
    $dateIso = trim((string)($post['dateIso'] ?? '2026-12-11'));
    $ts = strtotime($dateIso) ?: time();
    $pubDate = gmdate(DATE_RSS, $ts);
    $rawImg = trim((string)($post['visualKey'] ?? ''));
    $imgUrl = ($rawImg !== '' && strpos($rawImg, 'http') !== 0)
        ? ($baseUrl . '/' . ltrim($rawImg, '/'))
        : ($rawImg ?: ($baseUrl . '/assets/images/varvasayel_luxury_logo_1795549406078.jpg'));

    echo "    <item>\n";
    echo "      <title>" . $escXml($title) . "</title>\n";
    echo "      <link>" . $escXml($link) . "</link>\n";
    echo "      <guid isPermaLink=\"true\">" . $escXml($link) . "</guid>\n";
    echo "      <pubDate>{$pubDate}</pubDate>\n";
    echo "      <category>" . $escXml($category) . "</category>\n";
    echo "      <author>info@varvasayel.ir (" . $escXml($author) . ")</author>\n";
    echo "      <description>" . $escXml($excerpt) . "</description>\n";
    echo "      <media:content url=\"" . $escXml($imgUrl) . "\" medium=\"image\" />\n";
    echo "    </item>\n";
}

echo "  </channel>\n";
echo "</rss>\n";
