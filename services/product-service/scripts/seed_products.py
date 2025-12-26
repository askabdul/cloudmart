#!/usr/bin/env python3

import asyncio
import os
import sys
from datetime import datetime
from pathlib import Path

# Add the parent directory to Python path to import main
sys.path.append(str(Path(__file__).parent.parent))

from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import ConnectionFailure


async def seed_products():
    """Seed the products database with sample data"""

    # Database connection
    mongodb_url = os.getenv("MONGODB_URL", "mongodb://admin:admin123@localhost:27017")
    database_name = os.getenv("MONGODB_DATABASE", "products")

    print(f"🔌 Connecting to MongoDB: {mongodb_url}")

    try:
        client = AsyncIOMotorClient(mongodb_url)
        db = client[database_name]

        # Test connection
        await client.admin.command("ping")
        print("✅ Connected to MongoDB successfully")

        # Clear existing products (optional)
        existing_count = await db.products.count_documents({})
        if existing_count > 0:
            print(f"🗑️ Removing {existing_count} existing products...")
            await db.products.delete_many({})

        # Sample products data
        sample_products = [
            {
                "name": "Apple iPhone 15 Pro",
                "description": "The latest iPhone with titanium design, A17 Pro chip, and advanced camera system. Features a 6.1-inch Super Retina XDR display with ProMotion technology.",
                "short_description": "Latest iPhone with titanium design and A17 Pro chip",
                "sku": "IPHONE-15-PRO-128GB-TITAN",
                "category": "electronics",
                "subcategory": "smartphones",
                "brand": "Apple",
                "price": 999.00,
                "compare_price": 1099.00,
                "inventory_quantity": 50,
                "min_quantity": 1,
                "max_quantity": 5,
                "weight": 0.187,
                "dimensions": {"length": 146.6, "width": 70.6, "height": 8.25},
                "images": [
                    {
                        "url": "https://example.com/iphone15pro-titan.jpg",
                        "alt_text": "iPhone 15 Pro in Natural Titanium",
                        "is_primary": True,
                    }
                ],
                "variants": [
                    {
                        "name": "128GB Natural Titanium",
                        "sku": "IPHONE-15-PRO-128GB-TITAN",
                        "price": 999.00,
                        "inventory_quantity": 50,
                        "attributes": {"storage": "128GB", "color": "Natural Titanium"},
                    }
                ],
                "tags": ["smartphone", "apple", "5g", "wireless charging"],
                "attributes": {
                    "storage": "128GB",
                    "color": "Natural Titanium",
                    "display_size": "6.1 inches",
                    "chip": "A17 Pro",
                },
                "seo_title": "Apple iPhone 15 Pro - 128GB Natural Titanium",
                "seo_description": "Buy the new iPhone 15 Pro with titanium design and A17 Pro chip. Free shipping and warranty included.",
                "status": "active",
                "featured": True,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "Samsung Galaxy S23 Ultra",
                "description": "Premium Android smartphone with S Pen, 200MP camera, and 6.8-inch Dynamic AMOLED display. Perfect for productivity and creativity.",
                "short_description": "Premium Android with S Pen and 200MP camera",
                "sku": "GALAXY-S23-ULTRA-256GB-BLACK",
                "category": "electronics",
                "subcategory": "smartphones",
                "brand": "Samsung",
                "price": 849.00,
                "compare_price": 999.00,
                "inventory_quantity": 35,
                "min_quantity": 1,
                "max_quantity": 3,
                "weight": 0.234,
                "dimensions": {"length": 163.4, "width": 78.1, "height": 8.9},
                "images": [
                    {
                        "url": "https://example.com/galaxy-s23-ultra-black.jpg",
                        "alt_text": "Samsung Galaxy S23 Ultra in Phantom Black",
                        "is_primary": True,
                    }
                ],
                "tags": ["smartphone", "samsung", "android", "s-pen", "camera"],
                "attributes": {
                    "storage": "256GB",
                    "color": "Phantom Black",
                    "display_size": "6.8 inches",
                    "camera": "200MP",
                },
                "seo_title": "Samsung Galaxy S23 Ultra - 256GB Phantom Black",
                "seo_description": "Experience the power of Samsung Galaxy S23 Ultra with S Pen and 200MP camera.",
                "status": "active",
                "featured": True,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "Sony WH-1000XM5 Wireless Headphones",
                "description": "Industry-leading noise canceling with premium sound quality. Up to 30 hours of battery life with quick charge capability.",
                "short_description": "Premium wireless headphones with noise canceling",
                "sku": "SONY-WH1000XM5-BLACK",
                "category": "electronics",
                "subcategory": "audio",
                "brand": "Sony",
                "price": 349.99,
                "compare_price": 399.99,
                "inventory_quantity": 25,
                "min_quantity": 1,
                "max_quantity": 2,
                "weight": 0.250,
                "dimensions": {"length": 254, "width": 220, "height": 102},
                "images": [
                    {
                        "url": "https://example.com/sony-wh1000xm5-black.jpg",
                        "alt_text": "Sony WH-1000XM5 in Black",
                        "is_primary": True,
                    }
                ],
                "tags": ["headphones", "wireless", "noise-canceling", "sony"],
                "attributes": {
                    "color": "Black",
                    "battery_life": "30 hours",
                    "noise_canceling": "Yes",
                    "wireless": "Yes",
                },
                "status": "active",
                "featured": False,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "Levi's 501 Original Fit Jeans",
                "description": "The original blue jean since 1873. Straight fit through the seat and thigh with a straight leg. Made from 100% cotton denim.",
                "short_description": "Classic straight fit jeans in premium denim",
                "sku": "LEVIS-501-W32-L30-INDIGO",
                "category": "clothing",
                "subcategory": "jeans",
                "brand": "Levi's",
                "price": 89.50,
                "compare_price": 98.00,
                "inventory_quantity": 40,
                "min_quantity": 1,
                "max_quantity": 5,
                "weight": 0.650,
                "images": [
                    {
                        "url": "https://example.com/levis-501-indigo.jpg",
                        "alt_text": "Levi's 501 Original Fit Jeans in Indigo",
                        "is_primary": True,
                    }
                ],
                "variants": [
                    {
                        "name": "W32/L30",
                        "sku": "LEVIS-501-W32-L30-INDIGO",
                        "price": 89.50,
                        "inventory_quantity": 15,
                        "attributes": {
                            "waist": "32",
                            "length": "30",
                            "color": "Indigo",
                        },
                    },
                    {
                        "name": "W34/L32",
                        "sku": "LEVIS-501-W34-L32-INDIGO",
                        "price": 89.50,
                        "inventory_quantity": 25,
                        "attributes": {
                            "waist": "34",
                            "length": "32",
                            "color": "Indigo",
                        },
                    },
                ],
                "tags": ["jeans", "denim", "classic", "straight-fit"],
                "attributes": {
                    "material": "100% Cotton",
                    "fit": "Straight",
                    "color": "Indigo",
                    "care": "Machine wash cold",
                },
                "status": "active",
                "featured": False,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "KitchenAid Stand Mixer",
                "description": "Professional-grade stand mixer with 10-speed control and planetary mixing action. Perfect for baking and cooking enthusiasts.",
                "short_description": "Professional stand mixer with 10-speed control",
                "sku": "KITCHENAID-MIXER-5QT-RED",
                "category": "home",
                "subcategory": "kitchen appliances",
                "brand": "KitchenAid",
                "price": 379.99,
                "compare_price": 429.99,
                "inventory_quantity": 15,
                "min_quantity": 1,
                "max_quantity": 2,
                "weight": 10.9,
                "dimensions": {"length": 368, "width": 221, "height": 356},
                "images": [
                    {
                        "url": "https://example.com/kitchenaid-mixer-red.jpg",
                        "alt_text": "KitchenAid Stand Mixer in Empire Red",
                        "is_primary": True,
                    }
                ],
                "tags": ["kitchen", "mixer", "baking", "appliance"],
                "attributes": {
                    "capacity": "5 quarts",
                    "color": "Empire Red",
                    "speeds": "10",
                    "warranty": "1 year",
                },
                "status": "active",
                "featured": True,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "Nike Air Max 270",
                "description": "Lifestyle sneaker with large Max Air unit for all-day comfort. Features breathable mesh upper and durable rubber outsole.",
                "short_description": "Comfortable lifestyle sneaker with Max Air technology",
                "sku": "NIKE-AIRMAX270-US10-WHITE",
                "category": "clothing",
                "subcategory": "shoes",
                "brand": "Nike",
                "price": 139.99,
                "compare_price": 150.00,
                "inventory_quantity": 30,
                "min_quantity": 1,
                "max_quantity": 3,
                "weight": 0.500,
                "images": [
                    {
                        "url": "https://example.com/nike-airmax270-white.jpg",
                        "alt_text": "Nike Air Max 270 in White/Black",
                        "is_primary": True,
                    }
                ],
                "variants": [
                    {
                        "name": "US 10 - White/Black",
                        "sku": "NIKE-AIRMAX270-US10-WHITE",
                        "price": 139.99,
                        "inventory_quantity": 10,
                        "attributes": {"size": "US 10", "color": "White/Black"},
                    },
                    {
                        "name": "US 11 - White/Black",
                        "sku": "NIKE-AIRMAX270-US11-WHITE",
                        "price": 139.99,
                        "inventory_quantity": 20,
                        "attributes": {"size": "US 11", "color": "White/Black"},
                    },
                ],
                "tags": ["sneakers", "nike", "air-max", "lifestyle", "comfort"],
                "attributes": {
                    "material": "Mesh/Synthetic",
                    "sole": "Rubber",
                    "color": "White/Black",
                    "gender": "Unisex",
                },
                "status": "active",
                "featured": False,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "The Great Gatsby",
                "description": "F. Scott Fitzgerald's masterpiece about the Jazz Age. A classic American novel exploring themes of wealth, love, and the American Dream.",
                "short_description": "Classic American novel by F. Scott Fitzgerald",
                "sku": "BOOK-GREAT-GATSBY-PAPERBACK",
                "category": "books",
                "subcategory": "fiction",
                "brand": "Scribner",
                "price": 15.99,
                "compare_price": 18.99,
                "inventory_quantity": 75,
                "min_quantity": 1,
                "max_quantity": 10,
                "weight": 0.200,
                "dimensions": {"length": 203, "width": 133, "height": 12},
                "images": [
                    {
                        "url": "https://example.com/great-gatsby-cover.jpg",
                        "alt_text": "The Great Gatsby Paperback Cover",
                        "is_primary": True,
                    }
                ],
                "tags": ["book", "fiction", "classic", "american-literature"],
                "attributes": {
                    "author": "F. Scott Fitzgerald",
                    "publisher": "Scribner",
                    "pages": 180,
                    "language": "English",
                    "format": "Paperback",
                },
                "status": "active",
                "featured": False,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
            {
                "name": "Wilson Pro Staff Tennis Racket",
                "description": "Professional tennis racket used by tour players. Provides excellent control and precision for advanced players.",
                "short_description": "Professional tennis racket for advanced players",
                "sku": "WILSON-PROSTAFF-97-G3",
                "category": "sports",
                "subcategory": "tennis",
                "brand": "Wilson",
                "price": 189.99,
                "compare_price": 219.99,
                "inventory_quantity": 12,
                "min_quantity": 1,
                "max_quantity": 2,
                "weight": 0.315,
                "images": [
                    {
                        "url": "https://example.com/wilson-prostaff-racket.jpg",
                        "alt_text": "Wilson Pro Staff Tennis Racket",
                        "is_primary": True,
                    }
                ],
                "tags": ["tennis", "racket", "sports", "wilson", "professional"],
                "attributes": {
                    "head_size": "97 sq in",
                    "weight": "315g",
                    "grip_size": "3",
                    "string_pattern": "16x19",
                },
                "status": "active",
                "featured": False,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow(),
            },
        ]

        # Insert products
        print(f"📦 Inserting {len(sample_products)} sample products...")
        result = await db.products.insert_many(sample_products)

        print(f"✅ Successfully inserted {len(result.inserted_ids)} products")

        # Create indexes
        print("🔍 Creating database indexes...")
        await db.products.create_index("sku", unique=True)
        await db.products.create_index("category")
        await db.products.create_index("status")
        await db.products.create_index("featured")
        await db.products.create_index([("name", "text"), ("description", "text")])

        print("✅ Database indexes created successfully")

        # Print summary
        total_products = await db.products.count_documents({})
        categories = await db.products.distinct("category")
        featured_count = await db.products.count_documents({"featured": True})

        print("\n📊 Database Summary:")
        print(f"   Total products: {total_products}")
        print(f"   Categories: {', '.join(categories)}")
        print(f"   Featured products: {featured_count}")

        print("\n🎉 Product seeding completed successfully!")

    except ConnectionFailure as e:
        print(f"❌ Failed to connect to MongoDB: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"❌ Error during seeding: {e}")
        sys.exit(1)
    finally:
        if "client" in locals():
            client.close()
            print("🔌 Database connection closed")


if __name__ == "__main__":
    print("🌱 CloudMart Product Service - Database Seeder")
    print("=" * 50)

    # Load environment variables
    from dotenv import load_dotenv

    load_dotenv()

    # Run the seeding process
    asyncio.run(seed_products())
