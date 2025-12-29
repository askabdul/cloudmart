import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import winston from "winston";
import { v4 as uuidv4 } from "uuid";
import swaggerUi from "swagger-ui-express";
import * as fs from "fs";
import * as path from "path";
import YAML from "yaml";

// Load environment variables
dotenv.config();

// Configure logger
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  defaultMeta: { service: "product-service" },
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
      ),
    }),
  ],
});

// Product types and interfaces
enum ProductCategory {
  ELECTRONICS = "electronics",
  CLOTHING = "clothing",
  HOME = "home",
  BOOKS = "books",
  SPORTS = "sports",
  BEAUTY = "beauty",
  FOOD = "food",
  TOYS = "toys",
  AUTOMOTIVE = "automotive",
  OTHER = "other",
}

enum ProductStatus {
  ACTIVE = "active",
  INACTIVE = "inactive",
  DISCONTINUED = "discontinued",
  OUT_OF_STOCK = "out_of_stock",
}

interface ProductImage {
  url: string;
  alt_text?: string;
  is_primary: boolean;
}

interface ProductVariant {
  id: string;
  name: string;
  sku: string;
  price: number;
  compare_price?: number;
  inventory_quantity: number;
  attributes: Record<string, any>;
}

interface Product {
  id: string;
  name: string;
  description: string;
  short_description?: string;
  sku: string;
  category: ProductCategory;
  subcategory?: string;
  brand?: string;
  price: number;
  compare_price?: number;
  cost_price?: number;
  inventory_quantity: number;
  min_quantity: number;
  max_quantity?: number;
  weight?: number;
  dimensions?: Record<string, number>;
  images: ProductImage[];
  variants: ProductVariant[];
  tags: string[];
  attributes: Record<string, any>;
  seo_title?: string;
  seo_description?: string;
  status: ProductStatus;
  featured: boolean;
  created_at: Date;
  updated_at: Date;
  created_by?: string;
  updated_by?: string;
}

// In-memory storage (replace with MongoDB/database later)
let products: Product[] = [];
let productIdCounter = 1;

// Sample data initialization
const initializeSampleData = () => {
  const sampleProducts: Omit<Product, "id" | "created_at" | "updated_at">[] = [
    {
      name: "Apple iPhone 15 Pro",
      description:
        "The latest iPhone with titanium design, A17 Pro chip, and advanced camera system. Features a 6.1-inch Super Retina XDR display with ProMotion technology.",
      short_description: "Latest iPhone with titanium design and A17 Pro chip",
      sku: "IPHONE-15-PRO-128GB-TITAN",
      category: ProductCategory.ELECTRONICS,
      subcategory: "smartphones",
      brand: "Apple",
      price: 999.0,
      compare_price: 1099.0,
      inventory_quantity: 50,
      min_quantity: 1,
      max_quantity: 5,
      weight: 0.187,
      dimensions: { length: 146.6, width: 70.6, height: 8.25 },
      images: [
        {
          url: "https://example.com/iphone15pro-titan.jpg",
          alt_text: "iPhone 15 Pro in Natural Titanium",
          is_primary: true,
        },
      ],
      variants: [
        {
          id: uuidv4(),
          name: "128GB Natural Titanium",
          sku: "IPHONE-15-PRO-128GB-TITAN",
          price: 999.0,
          inventory_quantity: 50,
          attributes: { storage: "128GB", color: "Natural Titanium" },
        },
      ],
      tags: ["smartphone", "apple", "5g", "wireless charging"],
      attributes: {
        storage: "128GB",
        color: "Natural Titanium",
        display_size: "6.1 inches",
        chip: "A17 Pro",
      },
      seo_title: "Apple iPhone 15 Pro - 128GB Natural Titanium",
      seo_description:
        "Buy the new iPhone 15 Pro with titanium design and A17 Pro chip. Free shipping and warranty included.",
      status: ProductStatus.ACTIVE,
      featured: true,
    },
    {
      name: "Samsung Galaxy S23 Ultra",
      description:
        "Premium Android smartphone with S Pen, 200MP camera, and 6.8-inch Dynamic AMOLED display. Perfect for productivity and creativity.",
      short_description: "Premium Android with S Pen and 200MP camera",
      sku: "GALAXY-S23-ULTRA-256GB-BLACK",
      category: ProductCategory.ELECTRONICS,
      subcategory: "smartphones",
      brand: "Samsung",
      price: 849.0,
      compare_price: 999.0,
      inventory_quantity: 35,
      min_quantity: 1,
      max_quantity: 3,
      weight: 0.234,
      dimensions: { length: 163.4, width: 78.1, height: 8.9 },
      images: [
        {
          url: "https://example.com/galaxy-s23-ultra-black.jpg",
          alt_text: "Samsung Galaxy S23 Ultra in Phantom Black",
          is_primary: true,
        },
      ],
      variants: [],
      tags: ["smartphone", "samsung", "android", "s-pen", "camera"],
      attributes: {
        storage: "256GB",
        color: "Phantom Black",
        display_size: "6.8 inches",
        camera: "200MP",
      },
      seo_title: "Samsung Galaxy S23 Ultra - 256GB Phantom Black",
      seo_description:
        "Experience the power of Samsung Galaxy S23 Ultra with S Pen and 200MP camera.",
      status: ProductStatus.ACTIVE,
      featured: true,
    },
    {
      name: "Sony WH-1000XM5 Wireless Headphones",
      description:
        "Industry-leading noise canceling with premium sound quality. Up to 30 hours of battery life with quick charge capability.",
      short_description: "Premium wireless headphones with noise canceling",
      sku: "SONY-WH1000XM5-BLACK",
      category: ProductCategory.ELECTRONICS,
      subcategory: "audio",
      brand: "Sony",
      price: 349.99,
      compare_price: 399.99,
      inventory_quantity: 25,
      min_quantity: 1,
      max_quantity: 2,
      weight: 0.25,
      dimensions: { length: 254, width: 220, height: 102 },
      images: [
        {
          url: "https://example.com/sony-wh1000xm5-black.jpg",
          alt_text: "Sony WH-1000XM5 in Black",
          is_primary: true,
        },
      ],
      variants: [],
      tags: ["headphones", "wireless", "noise-canceling", "sony"],
      attributes: {
        color: "Black",
        battery_life: "30 hours",
        noise_canceling: "Yes",
        wireless: "Yes",
      },
      status: ProductStatus.ACTIVE,
      featured: false,
    },
    {
      name: "Levi's 501 Original Fit Jeans",
      description:
        "The original blue jean since 1873. Straight fit through the seat and thigh with a straight leg. Made from 100% cotton denim.",
      short_description: "Classic straight fit jeans in premium denim",
      sku: "LEVIS-501-W32-L30-INDIGO",
      category: ProductCategory.CLOTHING,
      subcategory: "jeans",
      brand: "Levi's",
      price: 89.5,
      compare_price: 98.0,
      inventory_quantity: 40,
      min_quantity: 1,
      max_quantity: 5,
      weight: 0.65,
      dimensions: {},
      images: [
        {
          url: "https://example.com/levis-501-indigo.jpg",
          alt_text: "Levi's 501 Original Fit Jeans in Indigo",
          is_primary: true,
        },
      ],
      variants: [
        {
          id: uuidv4(),
          name: "W32/L30",
          sku: "LEVIS-501-W32-L30-INDIGO",
          price: 89.5,
          inventory_quantity: 15,
          attributes: { waist: "32", length: "30", color: "Indigo" },
        },
        {
          id: uuidv4(),
          name: "W34/L32",
          sku: "LEVIS-501-W34-L32-INDIGO",
          price: 89.5,
          inventory_quantity: 25,
          attributes: { waist: "34", length: "32", color: "Indigo" },
        },
      ],
      tags: ["jeans", "denim", "classic", "straight-fit"],
      attributes: {
        material: "100% Cotton",
        fit: "Straight",
        color: "Indigo",
        care: "Machine wash cold",
      },
      status: ProductStatus.ACTIVE,
      featured: false,
    },
    {
      name: "KitchenAid Stand Mixer",
      description:
        "Professional-grade stand mixer with 10-speed control and planetary mixing action. Perfect for baking and cooking enthusiasts.",
      short_description: "Professional stand mixer with 10-speed control",
      sku: "KITCHENAID-MIXER-5QT-RED",
      category: ProductCategory.HOME,
      subcategory: "kitchen appliances",
      brand: "KitchenAid",
      price: 379.99,
      compare_price: 429.99,
      inventory_quantity: 15,
      min_quantity: 1,
      max_quantity: 2,
      weight: 10.9,
      dimensions: { length: 368, width: 221, height: 356 },
      images: [
        {
          url: "https://example.com/kitchenaid-mixer-red.jpg",
          alt_text: "KitchenAid Stand Mixer in Empire Red",
          is_primary: true,
        },
      ],
      variants: [],
      tags: ["kitchen", "mixer", "baking", "appliance"],
      attributes: {
        capacity: "5 quarts",
        color: "Empire Red",
        speeds: "10",
        warranty: "1 year",
      },
      status: ProductStatus.ACTIVE,
      featured: true,
    },
  ];

  products = sampleProducts.map((product, index) => ({
    ...product,
    id: uuidv4(),
    created_at: new Date(),
    updated_at: new Date(),
  }));

  logger.info(`Initialized ${products.length} sample products`);
};

class ProductService {
  private app: express.Application;

  constructor() {
    this.app = express();
    initializeSampleData();
    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
  }

  private setupSwaggerDocs(): void {
    try {
      // Load OpenAPI specification
      const apiDocPath = path.join(__dirname, "../docs/api.yaml");

      if (fs.existsSync(apiDocPath)) {
        const apiDoc = fs.readFileSync(apiDocPath, "utf8");
        const swaggerDocument = YAML.parse(apiDoc);

        // Swagger UI options
        const options = {
          explorer: true,
          swaggerOptions: {
            persistAuthorization: true,
            displayRequestDuration: true,
            filter: true,
            tagsSorter: "alpha",
            operationsSorter: "alpha",
          },
          customCss: `
            .swagger-ui .topbar { display: none }
            .swagger-ui .scheme-container { background: #fafafa; padding: 15px 0; }
          `,
          customSiteTitle: "CloudMart Product API Documentation",
        };

        // Setup Swagger UI
        this.app.use(
          "/docs",
          swaggerUi.serve,
          swaggerUi.setup(swaggerDocument, options),
        );

        logger.info("✅ Swagger documentation available at /docs");
      } else {
        logger.warn("⚠️  API documentation file not found:", apiDocPath);
      }
    } catch (error) {
      logger.error("❌ Failed to setup Swagger documentation:", error);
    }
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet());

    // CORS configuration
    this.app.use(
      cors({
        origin: process.env.CORS_ORIGINS?.split(",") || [
          "http://localhost:3000",
          "http://localhost:3001",
        ],
        credentials: true,
        methods: ["*"],
        allowedHeaders: ["*"],
      }),
    );

    // Compression and parsing
    this.app.use(compression());
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Logging
    this.app.use(morgan("combined"));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 1000, // limit each IP to 1000 requests per windowMs
      message: {
        error: "Too many requests from this IP, please try again later.",
      },
      standardHeaders: true,
      legacyHeaders: false,
    });
    this.app.use(limiter);

    // Request ID middleware
    this.app.use((req, res, next) => {
      req.headers["x-request-id"] =
        req.headers["x-request-id"] ||
        Math.random().toString(36).substring(2, 15);
      res.setHeader("x-request-id", req.headers["x-request-id"] as string);
      next();
    });
  }

  private setupRoutes(): void {
    // Root endpoint
    this.app.get("/", (req, res) => {
      res.json({
        message: "CloudMart Product Service",
        version: "1.0.0",
        service: "product-service",
        endpoints: {
          health: "/health",
          products: "/api/v1/products",
          categories: "/api/v1/categories",
          search: "/api/v1/products/search",
        },
        timestamp: new Date().toISOString(),
      });
    });

    // Health check
    this.app.get("/health", (req, res) => {
      const memoryUsage = process.memoryUsage();
      const database_status = {
        connected: true,
        products_count: products.length,
        type: "in-memory",
      };

      res.json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        service: "product-service",
        version: "1.0.0",
        database: database_status,
        memory: {
          used: `${Math.round(memoryUsage.heapUsed / 1024 / 1024)} MB`,
          total: `${Math.round(memoryUsage.heapTotal / 1024 / 1024)} MB`,
        },
        uptime: process.uptime(),
      });
    });

    // Get products with pagination and filtering
    this.app.get("/api/v1/products", (req, res) => {
      const page = parseInt(req.query.page as string) || 1;
      const size = Math.min(parseInt(req.query.size as string) || 20, 100);
      const category = req.query.category as string;
      const status = req.query.status as string;
      const featured = req.query.featured === "true";
      const search = req.query.search as string;

      let filteredProducts = [...products];

      // Apply filters
      if (category) {
        filteredProducts = filteredProducts.filter(
          (p) => p.category === category,
        );
      }
      if (status) {
        filteredProducts = filteredProducts.filter((p) => p.status === status);
      }
      if (req.query.featured !== undefined) {
        filteredProducts = filteredProducts.filter(
          (p) => p.featured === featured,
        );
      }
      if (search) {
        const searchLower = search.toLowerCase();
        filteredProducts = filteredProducts.filter(
          (p) =>
            p.name.toLowerCase().includes(searchLower) ||
            p.description.toLowerCase().includes(searchLower) ||
            p.tags.some((tag) => tag.toLowerCase().includes(searchLower)),
        );
      }

      // Pagination
      const total = filteredProducts.length;
      const pages = Math.ceil(total / size);
      const skip = (page - 1) * size;
      const paginatedProducts = filteredProducts.slice(skip, skip + size);

      res.json({
        products: paginatedProducts,
        total,
        page,
        size,
        pages,
      });
    });

    // Get product by ID
    this.app.get("/api/v1/products/:id", (req, res) => {
      const { id } = req.params;
      const product = products.find((p) => p.id === id);

      if (!product) {
        return res.status(404).json({
          error: "Product not found",
          id,
          timestamp: new Date().toISOString(),
        });
      }

      res.json(product);
    });

    // Create new product
    this.app.post("/api/v1/products", (req, res) => {
      try {
        const productData = req.body;

        // Check if SKU already exists
        const existingProduct = products.find((p) => p.sku === productData.sku);
        if (existingProduct) {
          return res.status(400).json({
            error: "Product with this SKU already exists",
            sku: productData.sku,
            timestamp: new Date().toISOString(),
          });
        }

        // Create new product
        const newProduct: Product = {
          id: uuidv4(),
          ...productData,
          status: productData.status || ProductStatus.ACTIVE,
          created_at: new Date(),
          updated_at: new Date(),
        };

        products.push(newProduct);

        res.status(201).json(newProduct);
      } catch (error) {
        res.status(400).json({
          error: "Invalid product data",
          message: error instanceof Error ? error.message : "Unknown error",
          timestamp: new Date().toISOString(),
        });
      }
    });

    // Update product
    this.app.put("/api/v1/products/:id", (req, res) => {
      const { id } = req.params;
      const productIndex = products.findIndex((p) => p.id === id);

      if (productIndex === -1) {
        return res.status(404).json({
          error: "Product not found",
          id,
          timestamp: new Date().toISOString(),
        });
      }

      // Update product
      products[productIndex] = {
        ...products[productIndex],
        ...req.body,
        id, // Ensure ID doesn't change
        updated_at: new Date(),
      };

      res.json(products[productIndex]);
    });

    // Delete product
    this.app.delete("/api/v1/products/:id", (req, res) => {
      const { id } = req.params;
      const productIndex = products.findIndex((p) => p.id === id);

      if (productIndex === -1) {
        return res.status(404).json({
          error: "Product not found",
          id,
          timestamp: new Date().toISOString(),
        });
      }

      products.splice(productIndex, 1);

      res.json({
        message: "Product deleted successfully",
        id,
        timestamp: new Date().toISOString(),
      });
    });

    // Get categories
    this.app.get("/api/v1/categories", (req, res) => {
      const usedCategories = [...new Set(products.map((p) => p.category))];
      const predefinedCategories = Object.values(ProductCategory);

      res.json({
        predefined_categories: predefinedCategories,
        used_categories: usedCategories,
      });
    });

    // Search products
    this.app.get("/api/v1/products/search", (req, res) => {
      const q = req.query.q as string;
      const page = parseInt(req.query.page as string) || 1;
      const size = Math.min(parseInt(req.query.size as string) || 20, 100);
      const category = req.query.category as string;

      if (!q) {
        return res.status(400).json({
          error: "Search query required",
          timestamp: new Date().toISOString(),
        });
      }

      const searchLower = q.toLowerCase();
      let searchResults = products.filter(
        (p) =>
          p.name.toLowerCase().includes(searchLower) ||
          p.description.toLowerCase().includes(searchLower) ||
          p.tags.some((tag) => tag.toLowerCase().includes(searchLower)) ||
          p.brand?.toLowerCase().includes(searchLower),
      );

      if (category) {
        searchResults = searchResults.filter((p) => p.category === category);
      }

      // Pagination
      const total = searchResults.length;
      const pages = Math.ceil(total / size);
      const skip = (page - 1) * size;
      const paginatedResults = searchResults.slice(skip, skip + size);

      res.json({
        products: paginatedResults,
        total,
        page,
        size,
        pages,
        query: q,
      });
    });

    // Get product by SKU
    this.app.get("/api/v1/products/sku/:sku", (req, res) => {
      const { sku } = req.params;
      const product = products.find((p) => p.sku === sku);

      if (!product) {
        return res.status(404).json({
          error: "Product not found",
          sku,
          timestamp: new Date().toISOString(),
        });
      }

      res.json(product);
    });
  }

  private setupErrorHandling(): void {
    // 404 handler
    this.app.use("*", (req, res) => {
      res.status(404).json({
        error: "Not Found",
        message: `The requested endpoint ${req.originalUrl} was not found.`,
        timestamp: new Date().toISOString(),
        requestId: req.headers["x-request-id"],
      });
    });

    // Global error handler
    this.app.use(
      (
        error: any,
        req: express.Request,
        res: express.Response,
        next: express.NextFunction,
      ) => {
        logger.error("Error:", {
          message: error.message,
          stack: error.stack,
          requestId: req.headers["x-request-id"],
          url: req.originalUrl,
          method: req.method,
        });

        res.status(error.status || 500).json({
          error: "Internal Server Error",
          message:
            process.env.NODE_ENV === "development"
              ? error.message
              : "An unexpected error occurred",
          timestamp: new Date().toISOString(),
          requestId: req.headers["x-request-id"],
        });
      },
    );
  }

  public async start(): Promise<void> {
    try {
      // Setup Swagger documentation
      this.setupSwaggerDocs();

      const port = parseInt(process.env.PORT || "3005", 10);
      const host = process.env.HOST || "localhost";

      this.app.listen(port, () => {
        logger.info("🚀 Product Service started successfully");
        logger.info(`📍 Server running on http://${host}:${port}`);
        logger.info(`🌍 Environment: ${process.env.NODE_ENV || "development"}`);
        logger.info(`🔗 Health Check: http://${host}:${port}/health`);
        logger.info(`📋 API Info: http://${host}:${port}/`);
        logger.info(`📚 API Docs: http://${host}:${port}/docs`);
        logger.info(`⏰ Started at: ${new Date().toISOString()}`);
        logger.info(`💾 Products loaded: ${products.length} items`);
      });
    } catch (error) {
      logger.error("❌ Failed to start Product Service:", error);
      process.exit(1);
    }
  }

  public async shutdown(): Promise<void> {
    logger.info("🛑 Product Service shutting down...");
    logger.info("✅ Product Service shut down successfully");
  }
}

// Handle graceful shutdown
const productService = new ProductService();

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received");
  await productService.shutdown();
  process.exit(0);
});

process.on("SIGINT", async () => {
  logger.info("SIGINT received");
  await productService.shutdown();
  process.exit(0);
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught Exception:", error);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  logger.error("Unhandled Promise Rejection:", reason);
  process.exit(1);
});

// Start the application
productService.start().catch((error) => {
  logger.error("Failed to start Product Service:", error);
  process.exit(1);
});

export { ProductService };
