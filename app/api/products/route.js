import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import Product from '@/models/Product';

// GET: Fetch all products
export async function GET() {
  try {
    await connectDB();
    
    const products = await Product.find({}).sort({ createdAt: -1 });
    
    return NextResponse.json({
      success: true,
      count: products.length,
      data: products,
    });
  } catch (error) {
    console.error('❌ GET Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to fetch products',
      },
      { status: 500 }
    );
  }
}

// POST: Add a new product
export async function POST(request) {
  try {
    await connectDB();
    
    const body = await request.json();
    const { name, price, stock, category } = body;

    // Validation
    if (!name || !price || stock === undefined || !category) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required fields: name, price, stock, category',
        },
        { status: 400 }
      );
    }

    // Create product
    const product = await Product.create({
      name,
      price,
      stock,
      category,
    });

    // 🤖 AUTOMATED LOW STOCK ALERT (Simulating Cron Job Logic)
    if (stock < 10) {
      console.log(`⚠️ LOW STOCK ALERT: ${name} (Stock: ${stock})`);
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Product created successfully',
        data: product,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('❌ POST Error:', error);
    
    // Handle Mongoose validation errors
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err) => err.message);
      return NextResponse.json(
        {
          success: false,
          error: messages,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: 'Failed to create product',
      },
      { status: 500 }
    );
  }
}