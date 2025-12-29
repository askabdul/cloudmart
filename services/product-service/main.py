import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional

import uvicorn
from bson import ObjectId
from fastapi import Depends, FastAPI, HTTPException, Path, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, Field
from pymongo.errors import ConnectionFailure

# Configure logging
logging.basicConfig(
    level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)


# Pydantic models
class PyObjectId(ObjectId):
    @classmethod
    def __get_validators__(cls):
        yield cls.validate

    @classmethod
    def validate(cls, v):
        if not ObjectId.is_valid(v):
            raise ValueError("Invalid ObjectId")
        return ObjectId(v)

    @classmethod
    def __modify_schema__(cls, field_schema):
        field_schema.update(type="string")


class ProductCategory(str, Enum):
    ELECTRONICS = "electronics"
    CLOTHING = "clothing"
    HOME = "home"
    BOOKS = "books"
    SPORTS = "sports"
    BEAUTY = "beauty"
    FOOD = "food"


class CartItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True, arbitrary_types_allowed=True)

    product_id: str = Field(alias="_id")
    quantity: int = Field(ge=1)
    price: float = Field(ge=0)
    added_at: datetime = Field(default_factory=datetime.utcnow)


class Cart(BaseModel):
    model_config = ConfigDict(populate_by_name=True, arbitrary_types_allowed=True)

    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    user_id: str
    items: List[CartItem] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    total: float = Field(default=0.0, ge=0)


class AddToCartRequest(BaseModel):
    product_id: str
    quantity: int = Field(ge=1, default=1)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(ge=0)


class CartItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True, arbitrary_types_allowed=True)

    product_id: str = Field(alias="_id")
    quantity: int = Field(ge=1)
    price: float = Field(ge=0)
    added_at: datetime = Field(default_factory=datetime.utcnow)


class Cart(BaseModel):
    model_config = ConfigDict(populate_by_name=True, arbitrary_types_allowed=True)

    id: Optional[PyObjectId] = Field(default=None, alias="_id")
    user_id: str
    items: List[CartItem] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    total: float = Field(default=0.0, ge=0)


class AddToCartRequest(BaseModel):
    product_id: str
    quantity: int = Field(ge=1, default=1)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(ge=0)
    TOYS = "toys"
    AUTOMOTIVE = "automotive"
    OTHER = "other"


class ProductStatus(str, Enum):
    ACTIVE = "active"
    INACTIVE = "inactive"
    DISCONTINUED = "discontinued"
    OUT_OF_STOCK = "out_of_stock"


class ProductImage(BaseModel):
    url: str
    alt_text: Optional[str] = None
    is_primary: bool = False


class ProductVariant(BaseModel):
    id: Optional[PyObjectId] = Field(default_factory=PyObjectId, alias="_id")
    name: str
    sku: str
    price: float = Field(..., gt=0)
    compare_price: Optional[float] = None
    inventory_quantity: int = Field(..., ge=0)
    attributes: Dict[str, Any] = {}

    model_config = ConfigDict(
        populate_by_name=True,
        arbitrary_types_allowed=True,
        json_encoders={ObjectId: str},
    )


class Product(BaseModel):
    id: Optional[PyObjectId] = Field(default_factory=PyObjectId, alias="_id")
    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=2000)
    short_description: Optional[str] = Field(None, max_length=500)
    sku: str = Field(..., min_length=1, max_length=100)
    category: ProductCategory
    subcategory: Optional[str] = None
    brand: Optional[str] = None
    price: float = Field(..., gt=0)
    compare_price: Optional[float] = None
    cost_price: Optional[float] = None
    inventory_quantity: int = Field(..., ge=0)
    min_quantity: int = Field(default=1, ge=1)
    max_quantity: Optional[int] = None
    weight: Optional[float] = None
    dimensions: Optional[Dict[str, float]] = None
    images: List[ProductImage] = []
    variants: List[ProductVariant] = []
    tags: List[str] = []
    attributes: Dict[str, Any] = {}
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    status: ProductStatus = ProductStatus.ACTIVE
    featured: bool = False
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    created_by: Optional[str] = None
    updated_by: Optional[str] = None

    model_config = ConfigDict(
        populate_by_name=True,
        arbitrary_types_allowed=True,
        json_encoders={ObjectId: str},
    )


class ProductCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., min_length=1, max_length=2000)
    short_description: Optional[str] = Field(None, max_length=500)
    sku: str = Field(..., min_length=1, max_length=100)
    category: ProductCategory
    subcategory: Optional[str] = None
    brand: Optional[str] = None
    price: float = Field(..., gt=0)
    compare_price: Optional[float] = None
    inventory_quantity: int = Field(..., ge=0)
    min_quantity: int = Field(default=1, ge=1)
    max_quantity: Optional[int] = None
    weight: Optional[float] = None
    dimensions: Optional[Dict[str, float]] = None
    images: List[ProductImage] = []
    variants: List[ProductVariant] = []
    tags: List[str] = []
    attributes: Dict[str, Any] = {}
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    featured: bool = False


class ProductUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, min_length=1, max_length=2000)
    short_description: Optional[str] = Field(None, max_length=500)
    category: Optional[ProductCategory] = None
    subcategory: Optional[str] = None
    brand: Optional[str] = None
    price: Optional[float] = Field(None, gt=0)
    compare_price: Optional[float] = None
    inventory_quantity: Optional[int] = Field(None, ge=0)
    min_quantity: Optional[int] = Field(None, ge=1)
    max_quantity: Optional[int] = None
    weight: Optional[float] = None
    dimensions: Optional[Dict[str, float]] = None
    images: Optional[List[ProductImage]] = None
    variants: Optional[List[ProductVariant]] = None
    tags: Optional[List[str]] = None
    attributes: Optional[Dict[str, Any]] = None
    seo_title: Optional[str] = None
    seo_description: Optional[str] = None
    status: Optional[ProductStatus] = None
    featured: Optional[bool] = None


class ProductResponse(BaseModel):
    id: str
    name: str
    description: str
    short_description: Optional[str]
    sku: str
    category: ProductCategory
    subcategory: Optional[str]
    brand: Optional[str]
    price: float
    compare_price: Optional[float]
    inventory_quantity: int
    min_quantity: int
    max_quantity: Optional[int]
    weight: Optional[float]
    dimensions: Optional[Dict[str, float]]
    images: List[ProductImage]
    variants: List[ProductVariant]
    tags: List[str]
    attributes: Dict[str, Any]
    seo_title: Optional[str]
    seo_description: Optional[str]
    status: ProductStatus
    featured: bool
    created_at: datetime
    updated_at: datetime


class ProductListResponse(BaseModel):
    products: List[ProductResponse]
    total: int
    page: int
    size: int
    pages: int


class HealthResponse(BaseModel):
    status: str
    timestamp: datetime
    service: str
    version: str
    database: Dict[str, Any]


# Database client
class Database:
    client: AsyncIOMotorClient = None
    database = None


database = Database()


async def get_database():
    return database.database


# Startup and shutdown events
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Product Service...")

    # Connect to MongoDB
    mongodb_url = os.getenv("MONGODB_URL", "mongodb://admin:admin123@localhost:27017")
    database_name = os.getenv("MONGODB_DATABASE", "products")

    try:
        database.client = AsyncIOMotorClient(mongodb_url)
        database.database = database.client[database_name]

        # Test connection
        await database.client.admin.command("ping")
        logger.info(f"Connected to MongoDB at {mongodb_url}")

        # Create indexes
        products_collection = database.database.products
        await products_collection.create_index("sku", unique=True)
        await products_collection.create_index("category")
        await products_collection.create_index("status")
        await products_collection.create_index("featured")
        await products_collection.create_index(
            [("name", "text"), ("description", "text")]
        )

        logger.info("Database indexes created")

    except ConnectionFailure as e:
        logger.error(f"Failed to connect to MongoDB: {e}")
        raise
    except Exception as e:
        logger.error(f"Database setup error: {e}")
        raise

    yield

    # Shutdown
    logger.info("Shutting down Product Service...")
    if database.client:
        database.client.close()
        logger.info("Database connection closed")


# Create FastAPI app
app = FastAPI(
    title="CloudMart Product Service",
    description="Product catalog management service for CloudMart e-commerce platform",
    version="1.0.0",
    lifespan=lifespan,
)

# Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv(
        "CORS_ORIGINS", "http://localhost:3000,http://localhost:3001"
    ).split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["*"],  # Configure this properly for production
)


# Helper functions
def product_helper(product) -> dict:
    """Convert MongoDB document to Product dict"""
    return {
        "id": str(product["_id"]),
        "name": product["name"],
        "description": product["description"],
        "short_description": product.get("short_description"),
        "sku": product["sku"],
        "category": product["category"],
        "subcategory": product.get("subcategory"),
        "brand": product.get("brand"),
        "price": product["price"],
        "compare_price": product.get("compare_price"),
        "inventory_quantity": product["inventory_quantity"],
        "min_quantity": product.get("min_quantity", 1),
        "max_quantity": product.get("max_quantity"),
        "weight": product.get("weight"),
        "dimensions": product.get("dimensions"),
        "images": product.get("images", []),
        "variants": product.get("variants", []),
        "tags": product.get("tags", []),
        "attributes": product.get("attributes", {}),
        "seo_title": product.get("seo_title"),
        "seo_description": product.get("seo_description"),
        "status": product.get("status", "active"),
        "featured": product.get("featured", False),
        "created_at": product.get("created_at", datetime.utcnow()),
        "updated_at": product.get("updated_at", datetime.utcnow()),
    }


# Routes
@app.get("/", response_model=Dict[str, Any])
async def root():
    """Root endpoint with service information"""
    return {
        "message": "CloudMart Product Service",
        "version": "1.0.0",
        "service": "product-service",
        "endpoints": {
            "health": "/health",
            "products": "/api/v1/products",
            "categories": "/api/v1/categories",
            "search": "/api/v1/products/search",
        },
        "timestamp": datetime.utcnow().isoformat(),
    }


@app.get("/health", response_model=HealthResponse)
async def health_check(db=Depends(get_database)):
    """Health check endpoint"""
    database_status = {"connected": False}

    try:
        # Test database connection
        await database.client.admin.command("ping")
        products_count = await db.products.count_documents({})
        database_status = {"connected": True, "products_count": products_count}
    except Exception as e:
        database_status = {"connected": False, "error": str(e)}

    return HealthResponse(
        status="healthy" if database_status["connected"] else "unhealthy",
        timestamp=datetime.utcnow(),
        service="product-service",
        version="1.0.0",
        database=database_status,
    )


@app.get("/api/v1/products", response_model=ProductListResponse)
async def get_products(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    category: Optional[ProductCategory] = None,
    status: Optional[ProductStatus] = None,
    featured: Optional[bool] = None,
    search: Optional[str] = None,
    db=Depends(get_database),
):
    """Get products with pagination and filtering"""

    # Build filter query
    filter_query = {}

    if category:
        filter_query["category"] = category.value

    if status:
        filter_query["status"] = status.value

    if featured is not None:
        filter_query["featured"] = featured

    if search:
        filter_query["$text"] = {"$search": search}

    # Calculate pagination
    skip = (page - 1) * size

    # Get products
    products_cursor = db.products.find(filter_query).skip(skip).limit(size)
    products = [
        product_helper(product)
        for product in await products_cursor.to_list(length=size)
    ]

    # Get total count
    total = await db.products.count_documents(filter_query)
    pages = (total + size - 1) // size

    return ProductListResponse(
        products=products, total=total, page=page, size=size, pages=pages
    )


@app.get("/api/v1/products/{product_id}", response_model=ProductResponse)
async def get_product(
    product_id: str = Path(..., description="Product ID"), db=Depends(get_database)
):
    """Get a specific product by ID"""

    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID")

    product = await db.products.find_one({"_id": ObjectId(product_id)})

    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    return ProductResponse(**product_helper(product))


@app.post("/api/v1/products", response_model=ProductResponse, status_code=201)
async def create_product(product_data: ProductCreate, db=Depends(get_database)):
    """Create a new product"""

    # Check if SKU already exists
    existing_product = await db.products.find_one({"sku": product_data.sku})
    if existing_product:
        raise HTTPException(
            status_code=400, detail="Product with this SKU already exists"
        )

    # Create product document
    product_dict = product_data.model_dump()
    product_dict["created_at"] = datetime.utcnow()
    product_dict["updated_at"] = datetime.utcnow()
    product_dict["status"] = ProductStatus.ACTIVE

    # Insert product
    result = await db.products.insert_one(product_dict)

    # Retrieve created product
    created_product = await db.products.find_one({"_id": result.inserted_id})

    return ProductResponse(**product_helper(created_product))


@app.put("/api/v1/products/{product_id}", response_model=ProductResponse)
async def update_product(
    product_id: str, product_data: ProductUpdate, db=Depends(get_database)
):
    """Update a product"""

    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID")

    # Check if product exists
    existing_product = await db.products.find_one({"_id": ObjectId(product_id)})
    if not existing_product:
        raise HTTPException(status_code=404, detail="Product not found")

    # Build update data
    update_data = {
        k: v
        for k, v in product_data.model_dump(exclude_unset=True).items()
        if v is not None
    }

    if update_data:
        update_data["updated_at"] = datetime.utcnow()

        # Update product
        await db.products.update_one(
            {"_id": ObjectId(product_id)}, {"$set": update_data}
        )

    # Retrieve updated product
    updated_product = await db.products.find_one({"_id": ObjectId(product_id)})

    return ProductResponse(**product_helper(updated_product))


@app.delete("/api/v1/products/{product_id}")
async def delete_product(product_id: str, db=Depends(get_database)):
    """Delete a product"""

    if not ObjectId.is_valid(product_id):
        raise HTTPException(status_code=400, detail="Invalid product ID")

    # Check if product exists
    existing_product = await db.products.find_one({"_id": ObjectId(product_id)})
    if not existing_product:
        raise HTTPException(status_code=404, detail="Product not found")

    # Delete product
    await db.products.delete_one({"_id": ObjectId(product_id)})

    return {"message": "Product deleted successfully"}


@app.get("/api/v1/categories")
async def get_categories(db=Depends(get_database)):
    """Get all product categories"""

    # Get unique categories from products
    categories = await db.products.distinct("category")

    # Also return predefined categories
    predefined_categories = [category.value for category in ProductCategory]

    return {
        "predefined_categories": predefined_categories,
        "used_categories": categories,
    }


@app.get("/api/v1/products/search")
async def search_products(
    q: str = Query(..., min_length=1, description="Search query"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    category: Optional[ProductCategory] = None,
    db=Depends(get_database),
):
    """Search products by name and description"""

    # Build search query
    search_query = {"$text": {"$search": q}}

    if category:
        search_query["category"] = category.value

    # Calculate pagination
    skip = (page - 1) * size

    # Search products
    products_cursor = (
        db.products.find(search_query, {"score": {"$meta": "textScore"}})
        .sort([("score", {"$meta": "textScore"})])
        .skip(skip)
        .limit(size)
    )

    products = [
        product_helper(product)
        for product in await products_cursor.to_list(length=size)
    ]

    # Get total count
    total = await db.products.count_documents(search_query)
    pages = (total + size - 1) // size

    return ProductListResponse(
        products=products, total=total, page=page, size=size, pages=pages
    )


@app.get("/api/v1/products/sku/{sku}", response_model=ProductResponse)
async def get_product_by_sku(
    sku: str = Path(..., description="Product SKU"), db=Depends(get_database)
):
    """Get a product by SKU"""

    product = await db.products.find_one({"sku": sku})

    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    return ProductResponse(**product_helper(product))


# Error handlers
@app.exception_handler(Exception)
async def general_exception_handler(request, exc):
    logger.error(f"Unhandled exception: {exc}")
    return {
        "error": "Internal server error",
        "message": "An unexpected error occurred",
        "timestamp": datetime.utcnow().isoformat(),
    }


if __name__ == "__main__":
    port = int(os.getenv("PORT", 3002))
    host = os.getenv("HOST", "0.0.0.0")

    logger.info(f"Starting Product Service on {host}:{port}")

    uvicorn.run(
        "main:app",
        host=host,
        port=port,
        reload=os.getenv("NODE_ENV", "development") == "development",
        log_level="info",
    )
