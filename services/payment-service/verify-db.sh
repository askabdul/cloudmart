#!/bin/bash

# Payment Service Database Verification Script
# ===========================================

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Print functions
print_header() {
    echo -e "${BLUE}================================${NC}"
    echo -e "${BLUE} Payment Service DB Verification${NC}"
    echo -e "${BLUE}================================${NC}"
    echo ""
}

print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Load environment variables
load_env() {
    if [ -f ".env" ]; then
        export $(cat .env | grep -v '^#' | xargs)
        print_success "Environment variables loaded from .env"
    else
        print_error ".env file not found"
        return 1
    fi
}

# Check if required tools are available
check_tools() {
    print_status "Checking required tools..."

    if ! command -v psql >/dev/null 2>&1; then
        print_error "psql is not installed or not in PATH"
        print_error "Please install PostgreSQL client tools"
        return 1
    fi

    if ! command -v node >/dev/null 2>&1; then
        print_error "Node.js is not installed or not in PATH"
        return 1
    fi

    print_success "Required tools are available"
}

# Parse DATABASE_URL
parse_database_url() {
    if [ -z "$DATABASE_URL" ]; then
        print_error "DATABASE_URL environment variable is not set"
        return 1
    fi

    # Extract components from DATABASE_URL
    # Format: postgresql://user:password@host:port/database
    DB_URL_REGEX="^postgresql://([^:]+):([^@]+)@([^:]+):([0-9]+)/(.+)$"

    if [[ $DATABASE_URL =~ $DB_URL_REGEX ]]; then
        DB_USER="${BASH_REMATCH[1]}"
        DB_PASSWORD="${BASH_REMATCH[2]}"
        DB_HOST="${BASH_REMATCH[3]}"
        DB_PORT="${BASH_REMATCH[4]}"
        DB_NAME="${BASH_REMATCH[5]}"

        print_success "Parsed DATABASE_URL successfully"
        echo "  Host: $DB_HOST"
        echo "  Port: $DB_PORT"
        echo "  Database: $DB_NAME"
        echo "  User: $DB_USER"
        echo ""
    else
        print_error "Invalid DATABASE_URL format"
        print_error "Expected: postgresql://user:password@host:port/database"
        return 1
    fi
}

# Test PostgreSQL server connection
test_pg_server() {
    print_status "Testing PostgreSQL server connection..."

    # Test connection to postgres database first
    if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -c "SELECT 1;" >/dev/null 2>&1; then
        print_success "PostgreSQL server is accessible"

        # Get server version
        SERVER_VERSION=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -t -c "SELECT version();" 2>/dev/null | head -1 | xargs)
        echo "  Server Version: $SERVER_VERSION"
        echo ""
    else
        print_error "Cannot connect to PostgreSQL server"
        print_error "Please ensure PostgreSQL is running and credentials are correct"
        return 1
    fi
}

# Check if payments database exists
check_payments_database() {
    print_status "Checking if '$DB_NAME' database exists..."

    DB_EXISTS=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -t -c "SELECT 1 FROM pg_database WHERE datname='$DB_NAME';" 2>/dev/null | xargs)

    if [ "$DB_EXISTS" = "1" ]; then
        print_success "'$DB_NAME' database exists"
    else
        print_warning "'$DB_NAME' database does not exist"
        print_status "Attempting to create '$DB_NAME' database..."

        if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -c "CREATE DATABASE $DB_NAME;" >/dev/null 2>&1; then
            print_success "'$DB_NAME' database created successfully"
        else
            print_error "Failed to create '$DB_NAME' database"
            print_error "You may need to create it manually or check permissions"
            return 1
        fi
    fi
}

# Test connection to payments database
test_payments_connection() {
    print_status "Testing connection to '$DB_NAME' database..."

    if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT 1;" >/dev/null 2>&1; then
        print_success "Successfully connected to '$DB_NAME' database"
    else
        print_error "Cannot connect to '$DB_NAME' database"
        return 1
    fi
}

# Check required PostgreSQL extensions
check_extensions() {
    print_status "Checking required PostgreSQL extensions..."

    REQUIRED_EXTENSIONS=("uuid-ossp" "pgcrypto" "btree_gist")

    for ext in "${REQUIRED_EXTENSIONS[@]}"; do
        EXT_EXISTS=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT 1 FROM pg_extension WHERE extname='$ext';" 2>/dev/null | xargs)

        if [ "$EXT_EXISTS" = "1" ]; then
            print_success "Extension '$ext' is installed"
        else
            print_warning "Extension '$ext' is not installed"
            print_status "Attempting to install '$ext' extension..."

            if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "CREATE EXTENSION IF NOT EXISTS \"$ext\";" >/dev/null 2>&1; then
                print_success "Extension '$ext' installed successfully"
            else
                print_warning "Could not install extension '$ext' (may require superuser privileges)"
            fi
        fi
    done
}

# Check Prisma schema and generate client
check_prisma() {
    print_status "Checking Prisma configuration..."

    if [ -f "prisma/schema.prisma" ]; then
        print_success "Prisma schema file found"

        # Check if Prisma client is generated
        if [ -d "node_modules/.prisma" ] || [ -d "node_modules/@prisma/client" ]; then
            print_success "Prisma client is generated"
        else
            print_warning "Prisma client not found, generating..."
            npm run db:generate >/dev/null 2>&1 && print_success "Prisma client generated" || print_warning "Failed to generate Prisma client"
        fi

        # Test Prisma connection
        print_status "Testing Prisma database connection..."
        if node -e "
            const { PrismaClient } = require('@prisma/client');
            const prisma = new PrismaClient();
            prisma.\$connect()
                .then(() => {
                    console.log('✅ Prisma connection successful');
                    return prisma.\$disconnect();
                })
                .catch(err => {
                    console.error('❌ Prisma connection failed:', err.message);
                    process.exit(1);
                });
        " 2>/dev/null; then
            print_success "Prisma can connect to the database"
        else
            print_error "Prisma cannot connect to the database"
            print_error "Check DATABASE_URL format and database accessibility"
        fi
    else
        print_warning "Prisma schema file not found at prisma/schema.prisma"
    fi
}

# Check payment service tables
check_payment_tables() {
    print_status "Checking payment service tables..."

    EXPECTED_TABLES=("payment_intents" "transactions" "refunds" "payment_methods" "webhook_events")

    for table in "${EXPECTED_TABLES[@]}"; do
        TABLE_EXISTS=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT 1 FROM information_schema.tables WHERE table_name='$table';" 2>/dev/null | xargs)

        if [ "$TABLE_EXISTS" = "1" ]; then
            # Get row count
            ROW_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM $table;" 2>/dev/null | xargs)
            print_success "Table '$table' exists ($ROW_COUNT rows)"
        else
            print_warning "Table '$table' does not exist"
        fi
    done

    # Check if we need to run migrations
    TABLE_COUNT=$(PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -t -c "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';" 2>/dev/null | xargs)

    if [ "$TABLE_COUNT" -eq 0 ]; then
        print_warning "No tables found. You may need to run database migrations:"
        print_warning "  npm run db:migrate"
    fi
}

# Performance test
performance_test() {
    print_status "Running basic performance test..."

    START_TIME=$(date +%s%N)
    PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -c "SELECT COUNT(*) FROM information_schema.tables;" >/dev/null 2>&1
    END_TIME=$(date +%s%N)

    DURATION_MS=$(( ($END_TIME - $START_TIME) / 1000000 ))

    if [ $DURATION_MS -lt 100 ]; then
        print_success "Database response time: ${DURATION_MS}ms (excellent)"
    elif [ $DURATION_MS -lt 500 ]; then
        print_success "Database response time: ${DURATION_MS}ms (good)"
    elif [ $DURATION_MS -lt 1000 ]; then
        print_warning "Database response time: ${DURATION_MS}ms (acceptable)"
    else
        print_warning "Database response time: ${DURATION_MS}ms (slow)"
    fi
}

# Display summary
display_summary() {
    echo ""
    echo -e "${BLUE}================================${NC}"
    echo -e "${BLUE} Verification Summary${NC}"
    echo -e "${BLUE}================================${NC}"
    echo ""
    echo -e "${GREEN}✅ Payment Service Database Verification Complete${NC}"
    echo ""
    echo -e "${BLUE}Database Information:${NC}"
    echo "  Name: $DB_NAME"
    echo "  Host: $DB_HOST:$DB_PORT"
    echo "  User: $DB_USER"
    echo ""
    echo -e "${BLUE}Next Steps:${NC}"
    echo "  1. If tables don't exist: npm run db:migrate"
    echo "  2. Start the payment service: npm run dev"
    echo "  3. Test API endpoints: curl http://localhost:3005/health"
    echo ""
}

# Main execution
main() {
    print_header

    # Run verification steps
    load_env || exit 1
    check_tools || exit 1
    parse_database_url || exit 1
    test_pg_server || exit 1
    check_payments_database || exit 1
    test_payments_connection || exit 1
    check_extensions
    check_prisma
    check_payment_tables
    performance_test

    display_summary
}

# Handle interruption
trap 'print_error "Verification interrupted"; exit 1' INT

# Run main function
main

exit 0
