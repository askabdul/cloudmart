"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcrypt_1 = __importDefault(require("bcrypt"));
const prisma = new client_1.PrismaClient();
async function main() {
    console.log('🌱 Starting database seeding...');
    const adminPassword = await bcrypt_1.default.hash('admin123', 12);
    const admin = await prisma.user.upsert({
        where: { email: 'admin@cloudmart.com' },
        update: {},
        create: {
            email: 'admin@cloudmart.com',
            firstName: 'Admin',
            lastName: 'User',
            password: adminPassword,
            phone: '+1-555-0100',
            emailVerified: true,
            phoneVerified: true,
            role: client_1.UserRole.SUPER_ADMIN,
            permissions: [
                'user:create',
                'user:read',
                'user:update',
                'user:delete',
                'product:create',
                'product:read',
                'product:update',
                'product:delete',
                'order:create',
                'order:read',
                'order:update',
                'order:delete',
                'admin:access',
                'system:manage'
            ],
        },
    });
    await prisma.userProfile.upsert({
        where: { userId: admin.id },
        update: {},
        create: {
            userId: admin.id,
            bio: 'System Administrator',
            company: 'CloudMart Inc.',
            location: 'San Francisco, CA',
            timezone: 'America/Los_Angeles',
            language: 'en',
            currency: 'USD',
            notifications: {
                email: true,
                push: true,
                sms: false,
                marketing: false,
                orderUpdates: true,
                securityAlerts: true
            },
            privacy: {
                profileVisibility: 'private',
                showEmail: false,
                showPhone: false
            },
            theme: 'dark',
            marketingEmails: false,
            productUpdates: true,
        },
    });
    const testPassword = await bcrypt_1.default.hash('test123', 12);
    const testUsers = [
        {
            email: 'john.doe@example.com',
            firstName: 'John',
            lastName: 'Doe',
            phone: '+1-555-0101',
            role: client_1.UserRole.USER,
        },
        {
            email: 'jane.smith@example.com',
            firstName: 'Jane',
            lastName: 'Smith',
            phone: '+1-555-0102',
            role: client_1.UserRole.USER,
        },
        {
            email: 'bob.manager@example.com',
            firstName: 'Bob',
            lastName: 'Manager',
            phone: '+1-555-0103',
            role: client_1.UserRole.STAFF,
        }
    ];
    for (const userData of testUsers) {
        const user = await prisma.user.upsert({
            where: { email: userData.email },
            update: {},
            create: {
                ...userData,
                password: testPassword,
                emailVerified: true,
                permissions: userData.role === client_1.UserRole.STAFF
                    ? ['user:read', 'product:read', 'order:read', 'order:update']
                    : ['user:read', 'product:read'],
            },
        });
        await prisma.userProfile.upsert({
            where: { userId: user.id },
            update: {},
            create: {
                userId: user.id,
                gender: Math.random() > 0.5 ? client_1.Gender.MALE : client_1.Gender.FEMALE,
                bio: `Test user profile for ${userData.firstName} ${userData.lastName}`,
                location: ['New York, NY', 'Los Angeles, CA', 'Chicago, IL'][Math.floor(Math.random() * 3)],
                timezone: 'America/New_York',
                language: 'en',
                currency: 'USD',
                notifications: {
                    email: true,
                    push: true,
                    sms: false,
                    marketing: Math.random() > 0.5,
                    orderUpdates: true,
                    securityAlerts: true
                },
                privacy: {
                    profileVisibility: 'public',
                    showEmail: false,
                    showPhone: false
                },
                theme: Math.random() > 0.5 ? 'light' : 'dark',
                marketingEmails: Math.random() > 0.5,
                productUpdates: true,
            },
        });
        const addresses = [
            {
                type: client_1.AddressType.SHIPPING,
                label: 'Home',
                firstName: userData.firstName,
                lastName: userData.lastName,
                street: '123 Main St',
                city: 'Anytown',
                state: 'CA',
                postalCode: '12345',
                country: 'US',
                phone: userData.phone,
                isDefault: true,
                isValidated: true,
            },
            {
                type: client_1.AddressType.BILLING,
                label: 'Billing',
                firstName: userData.firstName,
                lastName: userData.lastName,
                street: '456 Oak Ave',
                city: 'Another City',
                state: 'NY',
                postalCode: '67890',
                country: 'US',
                phone: userData.phone,
                isDefault: false,
                isValidated: true,
            }
        ];
        for (const addressData of addresses) {
            await prisma.address.create({
                data: {
                    userId: user.id,
                    ...addressData,
                },
            });
        }
        const notifications = [
            {
                type: client_1.NotificationType.ACCOUNT,
                title: 'Welcome to CloudMart!',
                message: 'Your account has been created successfully.',
                priority: client_1.NotificationPriority.NORMAL,
                data: { welcomeBonus: 10 },
            },
            {
                type: client_1.NotificationType.SYSTEM,
                title: 'System Maintenance',
                message: 'Scheduled maintenance will occur tonight from 2-4 AM EST.',
                priority: client_1.NotificationPriority.HIGH,
                data: { maintenanceWindow: '2024-01-15T02:00:00Z' },
            }
        ];
        for (const notificationData of notifications) {
            await prisma.userNotification.create({
                data: {
                    userId: user.id,
                    ...notificationData,
                },
            });
        }
    }
    const auditLogs = [
        {
            userId: admin.id,
            action: 'user:create',
            resource: 'user',
            resourceId: admin.id,
            newValues: { email: admin.email, role: admin.role },
            ipAddress: '127.0.0.1',
            userAgent: 'Seed Script',
            metadata: { source: 'database_seed' },
            severity: client_1.LogSeverity.INFO,
        },
        {
            action: 'system:startup',
            resource: 'system',
            ipAddress: '127.0.0.1',
            userAgent: 'System',
            metadata: { version: '1.0.0', environment: 'development' },
            severity: client_1.LogSeverity.INFO,
        }
    ];
    for (const logData of auditLogs) {
        await prisma.auditLog.create({
            data: logData,
        });
    }
    const loginAttempts = [
        {
            email: 'admin@cloudmart.com',
            ipAddress: '127.0.0.1',
            userAgent: 'Mozilla/5.0 (Test Browser)',
            success: true,
            location: 'San Francisco, CA',
        },
        {
            email: 'invalid@example.com',
            ipAddress: '192.168.1.100',
            userAgent: 'Mozilla/5.0 (Test Browser)',
            success: false,
            failureReason: 'Invalid credentials',
            location: 'Unknown',
        }
    ];
    for (const attemptData of loginAttempts) {
        await prisma.loginAttempt.create({
            data: attemptData,
        });
    }
    console.log('✅ Database seeding completed successfully!');
    console.log('📊 Created:');
    console.log('  - 1 Super Admin user (admin@cloudmart.com / admin123)');
    console.log('  - 3 Test users (password: test123)');
    console.log('  - User profiles and addresses');
    console.log('  - Sample notifications');
    console.log('  - Audit logs');
    console.log('  - Login attempt records');
    console.log('\n🔐 Login credentials:');
    console.log('  Super Admin: admin@cloudmart.com / admin123');
    console.log('  Test Users: [john.doe, jane.smith, bob.manager]@example.com / test123');
}
main()
    .then(async () => {
    await prisma.$disconnect();
})
    .catch(async (e) => {
    console.error('❌ Error during seeding:', e);
    await prisma.$disconnect();
    process.exit(1);
});
//# sourceMappingURL=seed.js.map