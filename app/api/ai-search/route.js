import Anthropic from '@anthropic-ai/sdk';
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
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('Anthropic is not configured');
    }

    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const completion = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 400,
      system: `Return only a valid JSON MongoDB filter object. Allowed Product fields: name, sku, category, price, stock, lowStockThreshold, isActive. Allowed logical operators: $and, $or. Allowed comparison operators: $eq, $ne, $lt, $lte, $gt, $gte, $in, $regex. Never use any other field or operator.`,
      messages: [{ role: 'user', content: query }],
    });
    const text = completion.content.find((item) => item.type === 'text')?.text || '';
    const candidate = JSON.parse(text);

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
