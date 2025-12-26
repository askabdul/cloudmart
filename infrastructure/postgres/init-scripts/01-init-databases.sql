-- PostgreSQL Initialization Script
-- This script creates multiple databases for different microservices

-- Create databases for each microservice
CREATE DATABASE users;
CREATE DATABASE products;
CREATE DATABASE orders;
CREATE DATABASE payments;
CREATE DATABASE inventory;
CREATE DATABASE notifications;

-- Create a dedicated user for each service (optional, for better security)
CREATE USER cloudmart_user WITH PASSWORD 'cloudmart_pass';
CREATE USER cloudmart_products WITH PASSWORD 'cloudmart_products_pass';
CREATE USER cloudmart_orders WITH PASSWORD 'cloudmart_orders_pass';
CREATE USER cloudmart_payments WITH PASSWORD 'cloudmart_payments_pass';
CREATE USER cloudmart_inventory WITH PASSWORD 'cloudmart_inventory_pass';
CREATE USER cloudmart_notifications WITH PASSWORD 'cloudmart_notifications_pass';

-- Grant privileges to users
GRANT ALL PRIVILEGES ON DATABASE users TO cloudmart_user;
GRANT ALL PRIVILEGES ON DATABASE products TO cloudmart_products;
GRANT ALL PRIVILEGES ON DATABASE orders TO cloudmart_orders;
GRANT ALL PRIVILEGES ON DATABASE payments TO cloudmart_payments;
GRANT ALL PRIVILEGES ON DATABASE inventory TO cloudmart_inventory;
GRANT ALL PRIVILEGES ON DATABASE notifications TO cloudmart_notifications;

-- Also grant privileges to the main postgres user for development
GRANT ALL PRIVILEGES ON DATABASE users TO postgres;
GRANT ALL PRIVILEGES ON DATABASE products TO postgres;
GRANT ALL PRIVILEGES ON DATABASE orders TO postgres;
GRANT ALL PRIVILEGES ON DATABASE payments TO postgres;
GRANT ALL PRIVILEGES ON DATABASE inventory TO postgres;
GRANT ALL PRIVILEGES ON DATABASE notifications TO postgres;

-- Enable necessary extensions for each database
\c users;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c products;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c orders;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c payments;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c inventory;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

\c notifications;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- Switch back to default database
\c postgres;

-- Log successful initialization
SELECT 'PostgreSQL databases initialized successfully for CloudMart microservices' AS status;
