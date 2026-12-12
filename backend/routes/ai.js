import { Router } from 'express';
import {
  GeminiConfigError,
  MISSING_API_KEY_MESSAGE,
  generateGeminiText,
  getGeminiModel,
  isGeminiConfigured,
} from '../utils/geminiClient.js';

const router = Router();

const MAX_TRANSCRIPT_CHARS = 30000;
const MAX_COMMENTS_FOR_AI = 150;
const MAX_SINGLE_COMMENT_CHARS = 600;

/**
 * Map Gemini SDK errors to clean, user-friendly HTTP responses.
 * @param {any} res
 * @param {any} error
 * @param {string} fallbackMessage
 */
function handleAiRouteError(res, error, fallbackMessage) {
  if (error instanceof GeminiConfigError || error?.code === 'MISSING_GEMINI_API_KEY') {
    return res.status(400).json({
      error: MISSING_API_KEY_MESSAGE,
      code: 'MISSING_GEMINI_API_KEY',
    });
  }

  const status = error?.status ?? error?.statusCode ?? error?.response?.status;
  const msg = String(error?.message || '');

  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(msg)
  ) {
    return res.status(401).json({
      error:
        'GEMINI_API_KEY không hợp lệ hoặc không có quyền truy cập model này. Vui lòng kiểm tra lại file backend/.env.',
      code: 'INVALID_GEMINI_API_KEY',
      details: msg,
    });
  }

  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return res.status(429).json({
      error:
        'Gemini API đang chạm giới hạn hạn mức/tốc độ (Quota / Rate Limit). Vui lòng thử lại sau vài giây.',
      code: 'GEMINI_RATE_LIMIT',
      details: msg,
    });
  }

  console.error('[AI API] Error:', error);
  return res.status(500).json({
    error: fallbackMessage,
    details: msg || 'Unknown error',
  });
}

/**
 * Safely truncate long transcripts around ~30,000 characters while preserving
 * the opening hook and as much body content as possible.
 * @param {string} text
 * @returns {{ text: string, wasTruncated: boolean, originalChars: number }}
 */
function truncateTranscriptSafely(text) {
  const clean = String(text || '').trim();
  const originalChars = clean.length;

  if (originalChars <= MAX_TRANSCRIPT_CHARS) {
    return { text: clean, wasTruncated: false, originalChars };
  }

  // Keep the first 26,000 chars (hook + core body) and the last 3,800 chars (conclusion/CTA)
  const headSize = 26000;
  const tailSize = 3800;
  const head = clean.slice(0, headSize).trimEnd();
  const tail = clean.slice(originalChars - tailSize).trimStart();

  return {
    text: `${head}\n\n[... Đã lược bớt phần giữa do transcript dài ${originalChars.toLocaleString('en-US')} ký tự ...]\n\n${tail}`,
    wasTruncated: true,
    originalChars,
  };
}

/**
 * Prioritize question comments (isQuestion: true) first (by likes DESC),
 * then top-liked non-question comments up to MAX_COMMENTS_FOR_AI (150).
 * @param {Array<{ text?: string, likes?: number, isQuestion?: boolean, replyCount?: number }>} rawComments
 */
function selectRepresentativeComments(rawComments) {
  const normalized = [];
  const seenText = new Set();

  for (const item of rawComments) {
    const rawText = String(item?.text || '').replace(/\s+/g, ' ').trim();
    if (!rawText) continue;

    const dedupeKey = rawText.toLowerCase().slice(0, 120);
    if (seenText.has(dedupeKey)) continue;
    seenText.add(dedupeKey);

    normalized.push({
      text:
        rawText.length > MAX_SINGLE_COMMENT_CHARS
          ? `${rawText.slice(0, MAX_SINGLE_COMMENT_CHARS)}...`
          : rawText,
      likes: Number(item?.likes) || 0,
      isQuestion: Boolean(item?.isQuestion),
    });
  }

  const questions = normalized
    .filter((c) => c.isQuestion)
    .sort((a, b) => b.likes - a.likes);

  const nonQuestions = normalized
    .filter((c) => !c.isQuestion)
    .sort((a, b) => b.likes - a.likes);

  // Reserve up to 100 slots for questions, fill remaining slots with top liked comments;
  // if fewer non-questions exist, allow more questions up to 150 total.
  const maxQuestionSlots = Math.min(questions.length, Math.max(100, MAX_COMMENTS_FOR_AI - nonQuestions.length));
  const pickedQuestions = questions.slice(0, maxQuestionSlots);
  const remainingSlots = MAX_COMMENTS_FOR_AI - pickedQuestions.length;
  const pickedOthers = nonQuestions.slice(0, Math.max(0, remainingSlots));

  return {
    selected: [...pickedQuestions, ...pickedOthers],
    prioritizedQuestions: pickedQuestions.length,
    totalNormalized: normalized.length,
  };
}

/**
 * GET /api/ai/status
 * Lightweight status endpoint for UI hints (never leaks the API key).
 */
router.get('/status', (_req, res) => {
  return res.json({
    configured: isGeminiConfigured(),
    model: getGeminiModel(),
  });
});

/**
 * POST /api/ai/analyze-transcript
 * Body: { title?: string, transcript: string, targetLang?: string }
 */
router.post('/analyze-transcript', async (req, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(400).json({
        error: MISSING_API_KEY_MESSAGE,
        code: 'MISSING_GEMINI_API_KEY',
      });
    }

    const body = req.body || {};
    const title = String(body.title || 'Không rõ tiêu đề').trim();
    const rawTranscript = String(body.transcript || '').trim();
    const targetLang = String(body.targetLang || 'vi').trim().toLowerCase() || 'vi';

    if (!rawTranscript || rawTranscript.length < 20) {
      return res.status(400).json({
        error: 'Nội dung transcript quá ngắn hoặc bị trống để AI phân tích.',
      });
    }

    const { text: safeTranscript, wasTruncated, originalChars } =
      truncateTranscriptSafely(rawTranscript);

    const languageDirective =
      targetLang === 'en'
        ? 'Trả lời bằng tiếng Anh chuyên nghiệp.'
        : 'Trả lời hoàn toàn bằng tiếng Việt tự nhiên, sắc sảo, dễ áp dụng thực chiến cho YouTuber.';

    const systemInstruction = `Bạn là Chuyên gia Chiến lược Nội dung YouTube & Biên kịch Giữ chân Người xem (YouTube Script Retention Strategist) hàng đầu. ${languageDirective} Phân tích đi thẳng vào trọng tâm, trích dẫn cụ thể câu chữ từ kịch bản khi cần, định dạng Markdown rõ ràng, sạch đẹp.`;

    const prompt = `Hãy phân tích chuyên sâu kịch bản (transcript) của video YouTube sau đây và trình bày kết quả theo ĐÚNG cấu trúc Markdown gồm 4 phần bắt buộc dưới đây (giữ nguyên tiêu đề 4 mục):

## 1. Phân tích Hook (30 giây đầu)
- Phân tích cách video giữ chân người xem ngay 30 giây đầu tiên.
- Chỉ ra câu mở đầu đắt giá nhất (trích dẫn ngắn nếu có) và tâm lý kích hoạt (curiosity gap, nỗi đau, lợi ích hứa hẹn, pattern interrupt...).

## 2. Cấu trúc kịch bản (Pacing & Storytelling)
- Chia các khung thời gian (nếu có timestamp) hoặc các luận điểm/chương chính của kịch bản.
- Chỉ ra các điểm giữ chân (retention triggers), vòng lặp mở (open loops), cách chuyển cảnh/nhịp điệu (pacing).

## 3. Điểm mạnh & Điểm có thể làm tốt hơn
- **Điểm mạnh đáng học hỏi:** Những yếu tố giúp video này thuyết phục và giữ người xem tốt.
- **Điểm yếu / Cơ hội vượt mặt đối thủ:** Những đoạn dài dòng, thiếu ví dụ, hụt nhịp hoặc chỗ có thể tối ưu để làm video hay hơn đối thủ.

## 4. Đề xuất 3 góc khai thác / Hook mới
- Đề xuất 3 góc tiếp cận mới dựa trên chủ đề này nhưng hấp dẫn, tò mò hoặc thực chiến hơn.
- Mỗi góc gồm: **Góc khai thác**, **Tiêu đề gợi ý** và **Câu Hook mở đầu 15 giây đầu tiên**.

---
**Tiêu đề video:** ${title}
${wasTruncated ? `*(Lưu ý: Transcript gốc dài ${originalChars.toLocaleString('en-US')} ký tự nên đã được cắt gọn an toàn còn ~${safeTranscript.length.toLocaleString('en-US')} ký tự, vẫn giữ nguyên phần đầu và phần kết.)*\n` : ''}
**Nội dung Transcript:**
"""
${safeTranscript}
"""`;

    const result = await generateGeminiText({
      prompt,
      systemInstruction,
      temperature: 0.65,
    });

    return res.json({
      analysis: result.text,
      model: result.model,
      wasTruncated,
      originalChars,
      analyzedChars: safeTranscript.length,
    });
  } catch (error) {
    return handleAiRouteError(
      res,
      error,
      'Không thể phân tích kịch bản bằng Gemini API lúc này.'
    );
  }
});

/**
 * POST /api/ai/analyze-comments
 * Body: { videoTitle?: string, comments: Array<{ text: string, likes?: number, isQuestion?: boolean }> }
 */
router.post('/analyze-comments', async (req, res) => {
  try {
    if (!isGeminiConfigured()) {
      return res.status(400).json({
        error: MISSING_API_KEY_MESSAGE,
        code: 'MISSING_GEMINI_API_KEY',
      });
    }

    const body = req.body || {};
    const videoTitle = String(body.videoTitle || 'Không rõ tiêu đề video').trim();
    const rawComments = body.comments;

    if (!Array.isArray(rawComments) || rawComments.length === 0) {
      return res.status(400).json({
        error: 'Danh sách bình luận (comments) không hợp lệ hoặc đang trống.',
      });
    }

    const { selected, prioritizedQuestions, totalNormalized } =
      selectRepresentativeComments(rawComments);

    if (selected.length === 0) {
      return res.status(400).json({
        error: 'Không có nội dung bình luận hợp lệ để AI phân tích.',
      });
    }

    const formattedComments = selected
      .map((c, idx) => {
        const tag = c.isQuestion ? '[QUESTION]' : '[COMMENT]';
        return `${idx + 1}. ${tag} (Likes: ${c.likes}) ${c.text}`;
      })
      .join('\n');

    const systemInstruction =
      'Bạn là Chuyên gia Nghiên cứu Khán giả YouTube & Khai thác Nỗi đau Khách hàng (Audience Research & Content Strategist). Luôn trả lời bằng tiếng Việt sắc bén, thực tế, gom nhóm vấn đề theo bằng chứng thực tế từ bình luận người xem (không bịa đặt), trình bày Markdown rõ ràng, dễ hành động.';

    const prompt = `Hãy phân tích tập dữ liệu ${selected.length} bình luận tiêu biểu (trong đó có ${prioritizedQuestions} bình luận dạng câu hỏi/thắc mắc được ưu tiên) của video YouTube sau đây và trình bày theo ĐÚNG cấu trúc Markdown gồm 4 phần bắt buộc dưới đây (giữ nguyên tiêu đề 4 mục):

## 1. Top 5 Nỗi đau (Pain Points) lớn nhất của người xem
- Liệt kê 5 nỗi đau/khó khăn/rào cản nổi bật nhất người xem đang gặp phải.
- Giải thích ngắn gọn vì sao họ bức xúc hoặc bế tắc, kèm ví dụ ngắn từ bình luận (nếu phù hợp).

## 2. Các câu hỏi lặp lại nhiều nhất chưa được giải đáp thỏa đáng
- Gom nhóm các câu hỏi phổ biến nhất mà người xem đang hỏi trong phần bình luận (đặc biệt các câu hỏi nhiều lượt thích hoặc lặp lại nhiều lần).

## 3. Phản hồi / Tranh cãi nổi bật (Sentiment)
- **Người xem khen / thích điều gì nhất ở video gốc:**
- **Người xem chê / nghi ngờ / tranh cãi điều gì:**

## 4. 5 Ý tưởng video mới (kèm tiêu đề gợi ý)
- Đề xuất 5 ý tưởng video mới giải quyết trực tiếp các nỗi đau & câu hỏi vừa phát hiện ở trên.
- Mỗi ý tưởng gồm: **Tiêu đề YouTube gợi ý** (thu hút click), **Nỗi đau giải quyết**, và **Góc nội dung trọng tâm**.

---
**Tiêu đề video gốc:** ${videoTitle}
**Danh sách bình luận tiêu biểu (${selected.length}/${totalNormalized} bình luận):**
${formattedComments}`;

    const result = await generateGeminiText({
      prompt,
      systemInstruction,
      temperature: 0.6,
    });

    return res.json({
      analysis: result.text,
      model: result.model,
      stats: {
        totalProvided: rawComments.length,
        analyzedCount: selected.length,
        prioritizedQuestions,
      },
    });
  } catch (error) {
    return handleAiRouteError(
      res,
      error,
      'Không thể tổng hợp Pain Points bằng Gemini API lúc này.'
    );
  }
});

export default router;
