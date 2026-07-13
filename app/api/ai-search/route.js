import Groq from 'groq-sdk';
import connectDB from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { parseJsonBody, successResponse, withRouteHandler } from '@/lib/api';
import { aiSearchSchema } from '@/lib/validation';
import Product from '@/models/Product';

const ALLOWED_FIELDS = new Set(['name', 'sku', 'category', 'price', 'stock', 'lowStockThreshold', 'isActive']);
const ALLOWED_OPERATORS = new Set(['$eq', '$ne', '$lt', '$lte', '$gt', '$gte', '$in', '$regex']);

function isScalar(value) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isSafeCondition(value) {
  if (isScalar(value)) return true;
  if (!value || Array.isArray(value) || typeof value !== 'object') return false;

  return Object.entries(value).every(([operator, operand]) => {
    if (!ALLOWED_OPERATORS.has(operator)) return false;
    if (operator === '$in') return Array.isArray(operand) && operand.every(isScalar);
    if (operator === '$regex') return typeof operand === 'string' && operand.length <= 100;
    return isScalar(operand);
  });
}

function isSafeFilter(filter, depth = 0) {
  if (!filter || Array.isArray(filter) || typeof filter !== 'object' || depth > 4) return false;

  return Object.entries(filter).every(([key, value]) => {
    if (key === '$and' || key === '$or') {
      return Array.isArray(value) && value.length > 0 && value.length <= 10 && value.every((item) => isSafeFilter(item, depth + 1));
    }

    return ALLOWED_FIELDS.has(key) && isSafeCondition(value);
  });
}

function fallbackFilter(query) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    $or: [
      { name: { $regex: escaped, $options: 'i' } },
      { category: { $regex: escaped, $options: 'i' } },
      { sku: { $regex: escaped, $options: 'i' } },
    ],
  };
}

export const POST = withRouteHandler(async (request) => {
  const user = await requireAuth(request, ['admin', 'user']);
  await connectDB();

  const { query } = aiSearchSchema.parse(await parseJsonBody(request));
  let filter;
  let fallbackUsed = false;

  try {
    if (!process.env.GROQ_API_KEY) {
      throw new Error('Groq is not configured');
    }

    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    const completion = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      max_tokens: 400,
      messages: [
        {
          role: 'system',
          content: `Return only a valid JSON MongoDB filter object. Allowed Product fields: name, sku, category, price, stock, lowStockThreshold, isActive. The 'category' field must only be compared against these exact case-sensitive values: 'Electronics', 'Clothing', 'Food', 'Books', 'Office', 'Hardware', 'Other' (map synonyms or case variations like "office products" or "electronics" to these exact values). Allowed logical operators: $and, $or. Allowed comparison operators: $eq, $ne, $lt, $lte, $gt, $gte, $in, $regex. Never use any other field or operator.`,
        },
        {
          role: 'user',
          content: query,
        },
      ],
    });
    const text = completion.choices[0]?.message?.content || '';
    
    // Strip markdown code fences if the model wraps the JSON anyway
    let cleanedText = text.trim();
    if (cleanedText.startsWith('```')) {
      cleanedText = cleanedText.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '');
    }

    const candidate = JSON.parse(cleanedText);

    if (!isSafeFilter(candidate)) {
      throw new Error('Model returned an unsafe filter');
    }

    filter = candidate;
  } catch (error) {
    filter = fallbackFilter(query);
    fallbackUsed = true;
  }

  if (user.role !== 'admin') {
    filter = { $and: [filter, { isActive: true }] };
  }

  const products = await Product.find(filter).sort({ createdAt: -1 }).limit(50).lean();

  return successResponse({
    items: products.map((product) => ({ ...product, _id: product._id.toString() })),
    fallbackUsed,
    message: fallbackUsed
      ? 'AI filter was unavailable or invalid; plain text search was used.'
      : 'AI search filter applied.',
  });
});
