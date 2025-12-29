#!/usr/bin/env node

/**
 * Email Service Configuration Helper for CloudMart Notification Service
 *
 * This interactive script helps you configure different email services
 * (Mailtrap, Gmail, SendGrid, Mailgun, etc.) for your notification service.
 *
 * Usage: node setup-email.js
 */

const readline = require('readline');
const fs = require('fs');
const path = require('path');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ENV_FILE_PATH = path.join(__dirname, '.env');

// Email service configurations
const EMAIL_SERVICES = {
  mailtrap: {
    name: 'Mailtrap (Development)',
    description: 'Perfect for development and testing. Catches emails without sending them.',
    config: {
      EMAIL_SERVICE: '',
      EMAIL_HOST: 'smtp.mailtrap.io',
      EMAIL_PORT: '2525',
      EMAIL_SECURE: 'false'
    },
    credentials: ['EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      '1. Go to https://mailtrap.io/ and create a free account',
      '2. Create an inbox (e.g., "CloudMart Development")',
      '3. Go to SMTP Settings and select "Nodemailer"',
      '4. Copy the username and password provided'
    ]
  },
  gmail: {
    name: 'Gmail (Personal/Small Production)',
    description: 'Free but requires 2FA and App Passwords. Good for small-scale use.',
    config: {
      EMAIL_SERVICE: 'gmail',
      EMAIL_HOST: 'smtp.gmail.com',
      EMAIL_PORT: '587',
      EMAIL_SECURE: 'false'
    },
    credentials: ['EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      '1. Enable 2FA on your Gmail account at https://myaccount.google.com/security',
      '2. Go to https://myaccount.google.com/apppasswords',
      '3. Generate an App Password for "Mail" > "Other (CloudMart)"',
      '4. Use your Gmail address as EMAIL_USER',
      '5. Use the 16-character App Password as EMAIL_PASSWORD'
    ]
  },
  sendgrid: {
    name: 'SendGrid (Production)',
    description: 'Professional email service. Great for production with 100 free emails/day.',
    config: {
      EMAIL_SERVICE: '',
      EMAIL_HOST: 'smtp.sendgrid.net',
      EMAIL_PORT: '587',
      EMAIL_SECURE: 'false'
    },
    credentials: ['EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      '1. Go to https://sendgrid.com/ and create a free account',
      '2. Go to Settings > API Keys',
      '3. Create a new API Key with "Full Access"',
      '4. Use "apikey" as EMAIL_USER',
      '5. Use your API key as EMAIL_PASSWORD'
    ]
  },
  mailgun: {
    name: 'Mailgun (Production)',
    description: 'Popular email service for developers. Good free tier and reliable.',
    config: {
      EMAIL_SERVICE: '',
      EMAIL_HOST: 'smtp.mailgun.org',
      EMAIL_PORT: '587',
      EMAIL_SECURE: 'false'
    },
    credentials: ['EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      '1. Go to https://www.mailgun.com/ and create an account',
      '2. Go to Sending > Domains',
      '3. Click on your sandbox domain',
      '4. Find the SMTP credentials section',
      '5. Use the provided username and password'
    ]
  },
  ses: {
    name: 'Amazon SES (Production)',
    description: 'AWS email service. Very cost-effective for high-volume sending.',
    config: {
      EMAIL_SERVICE: '',
      EMAIL_HOST: 'email-smtp.us-east-1.amazonaws.com',
      EMAIL_PORT: '587',
      EMAIL_SECURE: 'false'
    },
    credentials: ['EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      '1. Go to AWS SES console',
      '2. Verify your sending domain or email address',
      '3. Go to SMTP Settings and create SMTP credentials',
      '4. Use the generated username and password',
      '5. Make sure you\'re out of sandbox mode for production'
    ]
  },
  custom: {
    name: 'Custom SMTP (Other Provider)',
    description: 'Configure any other SMTP provider manually.',
    config: {},
    credentials: ['EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASSWORD'],
    instructions: [
      'You will be prompted to enter all SMTP settings manually.',
      'Get these details from your email provider\'s documentation.'
    ]
  }
};

// Utility functions
function question(prompt) {
  return new Promise((resolve) => {
    rl.question(prompt, resolve);
  });
}

function displayHeader() {
  console.log('\n🚀 CloudMart Email Service Configuration Helper\n');
  console.log('This tool will help you configure email services for your notification service.\n');
}

function displayServices() {
  console.log('Available Email Services:\n');
  Object.entries(EMAIL_SERVICES).forEach(([key, service], index) => {
    console.log(`${index + 1}. ${service.name}`);
    console.log(`   ${service.description}\n`);
  });
}

async function selectService() {
  const serviceKeys = Object.keys(EMAIL_SERVICES);

  while (true) {
    const choice = await question('Select email service (1-6): ');
    const index = parseInt(choice) - 1;

    if (index >= 0 && index < serviceKeys.length) {
      return serviceKeys[index];
    }

    console.log('❌ Invalid choice. Please select a number between 1 and 6.');
  }
}

function displayInstructions(service) {
  console.log(`\n📋 Setup Instructions for ${service.name}:\n`);
  service.instructions.forEach(instruction => {
    console.log(`   ${instruction}`);
  });
  console.log('');
}

async function collectCredentials(service, serviceKey) {
  console.log('🔑 Enter your credentials:\n');

  const credentials = {};

  for (const field of service.credentials) {
    let prompt = `${field}: `;
    let isPassword = field.includes('PASSWORD') || field.includes('KEY');

    if (isPassword) {
      prompt = `${field} (will be hidden): `;
    }

    // Add helpful hints for specific fields
    if (field === 'EMAIL_USER' && serviceKey === 'sendgrid') {
      prompt = `${field} (use "apikey"): `;
    } else if (field === 'EMAIL_USER' && serviceKey === 'gmail') {
      prompt = `${field} (your Gmail address): `;
    } else if (field === 'EMAIL_PASSWORD' && serviceKey === 'gmail') {
      prompt = `${field} (16-character App Password): `;
    }

    const value = await question(prompt);

    if (!value.trim()) {
      console.log(`❌ ${field} is required. Please try again.`);
      return null;
    }

    credentials[field] = value.trim();
  }

  return credentials;
}

function readExistingEnv() {
  if (!fs.existsSync(ENV_FILE_PATH)) {
    return {};
  }

  try {
    const content = fs.readFileSync(ENV_FILE_PATH, 'utf-8');
    const env = {};

    content.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const [key, ...valueParts] = trimmed.split('=');
        if (key && valueParts.length > 0) {
          env[key.trim()] = valueParts.join('=').trim();
        }
      }
    });

    return env;
  } catch (error) {
    console.log('⚠️  Could not read existing .env file, creating new one.');
    return {};
  }
}

function writeEnvFile(config) {
  const existingEnv = readExistingEnv();

  // Merge with existing configuration, prioritizing new email config
  const mergedConfig = { ...existingEnv, ...config };

  // Build .env content
  const lines = [
    '# CloudMart Notification Service Configuration',
    '# Generated by setup-email.js script',
    '',
    '# Server Configuration',
    `PORT=${mergedConfig.PORT || '3007'}`,
    `HOST=${mergedConfig.HOST || 'localhost'}`,
    `NODE_ENV=${mergedConfig.NODE_ENV || 'development'}`,
    `LOG_LEVEL=${mergedConfig.LOG_LEVEL || 'info'}`,
    '',
    '# Email Configuration',
    `EMAIL_SERVICE=${mergedConfig.EMAIL_SERVICE || ''}`,
    `EMAIL_HOST=${mergedConfig.EMAIL_HOST || ''}`,
    `EMAIL_PORT=${mergedConfig.EMAIL_PORT || '587'}`,
    `EMAIL_SECURE=${mergedConfig.EMAIL_SECURE || 'false'}`,
    `EMAIL_USER=${mergedConfig.EMAIL_USER || ''}`,
    `EMAIL_PASSWORD=${mergedConfig.EMAIL_PASSWORD || ''}`,
    `EMAIL_FROM_NAME=${mergedConfig.EMAIL_FROM_NAME || 'CloudMart'}`,
    `EMAIL_FROM_ADDRESS=${mergedConfig.EMAIL_FROM_ADDRESS || 'noreply@cloudmart.com'}`,
    '',
    '# RabbitMQ Configuration',
    `RABBITMQ_URL=${mergedConfig.RABBITMQ_URL || 'amqp://localhost:5672'}`,
    `RABBITMQ_EXCHANGE=${mergedConfig.RABBITMQ_EXCHANGE || 'cloudmart-notifications'}`,
    `EMAIL_QUEUE=${mergedConfig.EMAIL_QUEUE || 'email-notifications'}`,
    '',
    '# Feature Flags',
    `FEATURE_EMAIL=${mergedConfig.FEATURE_EMAIL || 'true'}`,
    `FEATURE_SMS=${mergedConfig.FEATURE_SMS || 'false'}`,
    `FEATURE_PUSH=${mergedConfig.FEATURE_PUSH || 'false'}`,
    '',
    '# Security',
    `JWT_SECRET=${mergedConfig.JWT_SECRET || 'your-super-secret-jwt-key-change-this-in-production'}`,
    '',
    '# Add other existing configurations'
  ];

  // Add any other existing environment variables not covered above
  Object.entries(mergedConfig).forEach(([key, value]) => {
    const coveredKeys = [
      'PORT', 'HOST', 'NODE_ENV', 'LOG_LEVEL',
      'EMAIL_SERVICE', 'EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_SECURE',
      'EMAIL_USER', 'EMAIL_PASSWORD', 'EMAIL_FROM_NAME', 'EMAIL_FROM_ADDRESS',
      'RABBITMQ_URL', 'RABBITMQ_EXCHANGE', 'EMAIL_QUEUE',
      'FEATURE_EMAIL', 'FEATURE_SMS', 'FEATURE_PUSH', 'JWT_SECRET'
    ];

    if (!coveredKeys.includes(key)) {
      lines.push(`${key}=${value}`);
    }
  });

  try {
    fs.writeFileSync(ENV_FILE_PATH, lines.join('\n'));
    return true;
  } catch (error) {
    console.error('❌ Failed to write .env file:', error.message);
    return false;
  }
}

async function testConfiguration() {
  console.log('\n🧪 Testing email configuration...\n');

  try {
    const { testGmailConnection } = require('./test-gmail.js');
    const result = await testGmailConnection();

    if (result.success) {
      console.log('✅ Email configuration test passed!');

      const sendTest = await question('\nWould you like to send a test email? (y/n): ');

      if (sendTest.toLowerCase() === 'y' || sendTest.toLowerCase() === 'yes') {
        const { sendTestEmail } = require('./test-gmail.js');
        const emailResult = await sendTestEmail(result.transporter);

        if (emailResult.success) {
          console.log('✅ Test email sent successfully!');
        } else {
          console.log('⚠️  Test email failed, but connection works.');
        }
      }
    } else {
      console.log('❌ Email configuration test failed.');
      console.log('Please check your credentials and try again.');
    }
  } catch (error) {
    console.log('⚠️  Could not run automatic test. Please run manually:');
    console.log('   node test-gmail.js');
  }
}

async function main() {
  try {
    displayHeader();
    displayServices();

    const selectedServiceKey = await selectService();
    const selectedService = EMAIL_SERVICES[selectedServiceKey];

    console.log(`\n✅ Selected: ${selectedService.name}\n`);

    displayInstructions(selectedService);

    const ready = await question('Have you completed the setup steps above? (y/n): ');

    if (ready.toLowerCase() !== 'y' && ready.toLowerCase() !== 'yes') {
      console.log('\n📋 Please complete the setup steps and run this script again.');
      console.log('   node setup-email.js\n');
      process.exit(0);
    }

    const credentials = await collectCredentials(selectedService, selectedServiceKey);

    if (!credentials) {
      console.log('\n❌ Configuration failed. Please try again.');
      process.exit(1);
    }

    // Build final configuration
    const finalConfig = {
      ...selectedService.config,
      ...credentials
    };

    // Handle custom FROM settings
    if (selectedServiceKey !== 'custom') {
      const fromName = await question(`Email FROM name (CloudMart): `) || 'CloudMart';
      const fromAddress = await question(`Email FROM address (noreply@cloudmart.com): `) || 'noreply@cloudmart.com';

      finalConfig.EMAIL_FROM_NAME = fromName;
      finalConfig.EMAIL_FROM_ADDRESS = fromAddress;
    }

    console.log('\n💾 Writing configuration to .env file...');

    if (writeEnvFile(finalConfig)) {
      console.log('✅ Configuration saved successfully!');

      console.log('\n📁 Configuration written to:');
      console.log(`   ${ENV_FILE_PATH}`);

      await testConfiguration();

      console.log('\n🎉 Email service configuration complete!');
      console.log('\nNext steps:');
      console.log('1. Start your notification service: npm run dev');
      console.log('2. Monitor logs for any issues');
      console.log('3. Test with actual notifications\n');

    } else {
      console.log('❌ Failed to save configuration.');
      console.log('Please check file permissions and try again.');
      process.exit(1);
    }

  } catch (error) {
    console.error('\n💥 An error occurred:', error.message);
    process.exit(1);
  } finally {
    rl.close();
  }
}

// Show help
if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('CloudMart Email Service Configuration Helper\n');
  console.log('This interactive script helps you configure email services for your notification service.\n');
  console.log('Supported services:');
  console.log('- Mailtrap (development/testing)');
  console.log('- Gmail (personal/small production)');
  console.log('- SendGrid (production)');
  console.log('- Mailgun (production)');
  console.log('- Amazon SES (production)');
  console.log('- Custom SMTP (any provider)\n');
  console.log('Usage: node setup-email.js\n');
  process.exit(0);
}

// Run the main function if this script is executed directly
if (require.main === module) {
  main();
}

module.exports = {
  EMAIL_SERVICES,
  readExistingEnv,
  writeEnvFile
};
