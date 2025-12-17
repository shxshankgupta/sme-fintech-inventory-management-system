# 📦 SME Fintech Inventory Platform

A full-stack inventory management system built for Small and Medium Enterprises (SMEs) with real-time stock tracking, automated alerts, and integrated payment processing capabilities.

![Next.js](https://img.shields.io/badge/Next.js-14-black)
![MongoDB](https://img.shields.io/badge/MongoDB-Database-green)
![TailwindCSS](https://img.shields.io/badge/TailwindCSS-Styling-blue)

## 🌟 Features

### Core Functionality

- ✅ **Real-time Inventory Tracking** - Monitor stock levels across all products
- ✅ **Automated Low Stock Alerts** - Console warnings when stock falls below 10 units
- ✅ **Portfolio Analytics** - Live calculation of total inventory value
- ✅ **RESTful API** - Full CRUD operations for product management
- ✅ **Mock Payment Integration** - Stripe checkout simulation for stock purchases

### Technical Highlights

- 🚀 Server-side rendering with Next.js 14 App Router
- 🔄 Connection pooling with MongoDB caching (prevents "too many connections" errors)
- 🎨 Modern, responsive UI with Tailwind CSS
- 📊 Real-time data synchronization
- 🛡️ Mongoose schema validation

---

## 🛠️ Tech Stack

| Layer        | Technology              | Purpose                     |
| ------------ | ----------------------- | --------------------------- |
| **Frontend** | Next.js 14 (App Router) | React framework with SSR    |
| **Styling**  | Tailwind CSS            | Utility-first CSS framework |
| **Backend**  | Next.js API Routes      | RESTful API endpoints       |
| **Database** | MongoDB                 | NoSQL document database     |
| **ODM**      | Mongoose                | MongoDB object modeling     |
| **Runtime**  | Node.js                 | JavaScript runtime          |

---

## 📁 Project Structure

```
inventory-platform/
├── app/
│   ├── api/
│   │   └── products/
│   │       └── route.js          # GET & POST API endpoints
│   ├── page.js                   # Main dashboard UI
│   ├── layout.js                 # Root layout
│   └── globals.css               # Global styles
├── components/
│   └── AddProductForm.js         # Product creation form
├── lib/
│   └── db.js                     # MongoDB connection with caching
├── models/
│   └── Product.js                # Mongoose schema
├── .env.local                    # Environment variables
└── package.json
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18+ installed
- MongoDB installed locally OR MongoDB Atlas account

### Installation

1. **Clone the repository**

```bash
git clone <your-repo-url>
cd inventory-platform
```

2. **Install dependencies**

```bash
npm install
```

3. **Configure environment variables**

Create `.env.local` in the project root:

```env
MONGODB_URI=mongodb://localhost:27017/inventory-db
# Or for MongoDB Atlas:
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/inventory-db
```

4. **Run the development server**

```bash
npm run dev
```

5. **Open your browser**

```
http://localhost:3000
```

---

## 📡 API Endpoints

### Get All Products

```http
GET /api/products
```

**Response:**

```json
{
  "success": true,
  "count": 5,
  "data": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "name": "Laptop Charger",
      "price": 45.99,
      "stock": 5,
      "category": "Electronics",
      "createdAt": "2024-12-17T10:30:00.000Z",
      "updatedAt": "2024-12-17T10:30:00.000Z"
    }
  ]
}
```

### Add New Product

```http
POST /api/products
Content-Type: application/json

{
  "name": "Gaming Mouse",
  "price": 59.99,
  "stock": 25,
  "category": "Electronics"
}
```

**Response:**

```json
{
  "success": true,
  "message": "Product created successfully",
  "data": { ... }
}
```

---

## 🧪 Testing the API

### Using cURL

**Add a product:**

```bash
curl -X POST http://localhost:3000/api/products \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Wireless Keyboard",
    "price": 79.99,
    "stock": 8,
    "category": "Electronics"
  }'
```

**Fetch all products:**

```bash
curl http://localhost:3000/api/products
```

### Using Postman

1. Import the API endpoints
2. Set method to POST/GET
3. Add JSON body for POST requests
4. Send request to `http://localhost:3000/api/products`

---

## 💡 Key Features Explained

### 1. Connection Caching

The `lib/db.js` file implements MongoDB connection caching using `global.mongoose`:

- Prevents "too many connections" errors during hot reloads
- Reuses existing connections
- Essential for serverless deployments

### 2. Automated Stock Alerts

When stock drops below 10 units during product creation:

```javascript
if (stock < 10) {
  console.log(`⚠️ LOW STOCK ALERT: ${name} (Stock: ${stock})`);
}
```

This simulates a cron job and can be extended to send emails/SMS.

### 3. Portfolio Analytics

Real-time calculation of total inventory value:

```javascript
totalValue = Σ(product.price × product.stock)
```

### 4. Mock Stripe Integration

Simulates payment checkout flow:

- Logs transaction details to console
- Shows browser alert
- Ready for real Stripe API integration

---

## 🎨 UI Components

### Dashboard Features

- **Portfolio Widget**: Displays total inventory value with gradient styling
- **Product Table**: Lists all products with color-coded stock status
- **Summary Cards**: Quick stats (In Stock, Low Stock, Out of Stock)
- **Add Product Form**: Inline product creation without page reload
- **Buy Stock Button**: Mock Stripe checkout for each product

### Stock Status Badges

- 🟢 **Green** = In Stock (≥10 units)
- 🟡 **Yellow** = Low Stock (1-9 units)
- 🔴 **Red** = Out of Stock (0 units)

---

## 🔒 Data Validation

### Product Schema Validation

- **Name**: Required, max 100 characters
- **Price**: Required, must be ≥ 0
- **Stock**: Required, must be ≥ 0, defaults to 0
- **Category**: Required, must be one of: Electronics, Clothing, Food, Books, Other

---

## 🚀 Production Deployment

### Vercel (Recommended)

```bash
npm install -g vercel
vercel
```

### Environment Variables

Add these to your hosting platform:

```
MONGODB_URI=your_production_mongodb_uri
```

### Build Command

```bash
npm run build
```

---

## 🐛 Common Issues & Solutions

### Issue: "Too many connections" error

**Solution**: The connection caching in `lib/db.js` prevents this. Ensure you're importing and calling `connectDB()` in API routes.

### Issue: Products not displaying

**Solution**:

1. Check MongoDB is running: `mongosh`
2. Verify `.env.local` has correct MONGODB_URI
3. Check console for errors

### Issue: Form not submitting

**Solution**: Open browser DevTools → Console to see error messages

---

## 📈 Future Enhancements

- [ ] User authentication (NextAuth.js)
- [ ] Real Stripe payment integration
- [ ] Email/SMS alerts for low stock
- [ ] Product image uploads
- [ ] Export data to CSV/PDF
- [ ] Multi-user role management
- [ ] Advanced analytics dashboard
- [ ] Barcode scanning integration

---

## 🤝 Contributing

Contributions are welcome! Please follow these steps:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## 👤 Author

**Shashank**

- GitHub: [@shxshankgupta](https://github.com/shxshankgupta)
- LinkedIn: [shxshankgupta](https://linkedin.com/in/shxshankgupta)
- Email: shxshankgupta@gmail.com

---

## 🙏 Acknowledgments

- Next.js team for the amazing framework
- MongoDB for the flexible database
- Tailwind CSS for beautiful styling utilities
- The open-source community

---

## 📞 Support

For support, email shxshankgupta@gmail.com or open an issue in the GitHub repository.

---

**⭐ If you found this project helpful, please give it a star!**
