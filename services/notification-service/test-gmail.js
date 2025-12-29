#!/usr/bin/env node

/**
 * Gmail Configuration Test Script for CloudMart Notification Service
 *
 * This script tests your Gmail SMTP configuration without starting the full service.
 * Run this to diagnose Gmail authentication issues.
 *
 * Usage: node test-gmail.js
 */

const nodemailer = require("nodemailer");
const dotenv = require("dotenv");
const path = require("path");

// Load environment variables
dotenv.config();

console.log("🔍 CloudMart Gmail Configuration Test\n");

// Check if required environment variables exist
function checkEnvironmentVariables() {
  const required = ["EMAIL_USER", "EMAIL_PASSWORD"];
  const missing = [];

  console.log("📋 Checking environment variables...");

  required.forEach((variable) => {
    const value = process.env[variable];
    if (!value || value.trim() === "") {
      missing.push(variable);
      console.log(`❌ ${variable}: NOT SET`);
    } else {
      // Mask password for security
      const displayValue =
        variable === "EMAIL_PASSWORD"
          ? "*".repeat(Math.min(value.length, 16))
          : value;
      console.log(`✅ ${variable}: ${displayValue}`);
    }
  });

  if (missing.length > 0) {
    console.log(
      `\n❌ Missing required environment variables: ${missing.join(", ")}`,
    );
    console.log(
      "Please check your .env file and ensure these variables are set.\n",
    );
    return false;
  }

  console.log("✅ All required environment variables are set\n");
  return true;
}

// Validate email format
function validateEmailFormat(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Test Gmail SMTP connection
async function testGmailConnection() {
  console.log("🔌 Testing Gmail SMTP connection...");

  const config = {
    host: process.env.EMAIL_HOST || "smtp.gmail.com",
    port: parseInt(process.env.EMAIL_PORT || "587", 10),
    secure: process.env.EMAIL_SECURE === "true",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
    timeout: 10000, // 10 second timeout
  };

  console.log(
    `📡 Connecting to ${config.host}:${config.port} (secure: ${config.secure})`,
  );
  console.log(`👤 User: ${config.auth.user}\n`);

  const transporter = nodemailer.createTransport(config);

  try {
    // Test connection
    await new Promise((resolve, reject) => {
      transporter.verify((error, success) => {
        if (error) {
          reject(error);
        } else {
          resolve(success);
        }
      });
    });

    console.log("✅ Gmail SMTP connection successful!\n");
    return { success: true, transporter };
  } catch (error) {
    console.log("❌ Gmail SMTP connection failed!\n");
    console.log("Error details:");
    console.log(`Code: ${error.code || "Unknown"}`);
    console.log(`Message: ${error.message || "Unknown error"}\n`);

    // Provide specific troubleshooting advice
    if (
      error.message.includes("535") ||
      error.message.includes("Username and Password not accepted")
    ) {
      console.log("🔧 TROUBLESHOOTING: Authentication Error (535)");
      console.log(
        "This error means your credentials are incorrect. Try these steps:",
      );
      console.log("1. Ensure 2FA is enabled on your Gmail account");
      console.log(
        "2. Generate a NEW App Password (not your regular Gmail password)",
      );
      console.log(
        "3. Copy the App Password exactly as shown (including spaces)",
      );
      console.log("4. Update your .env file with the new App Password");
      console.log("5. Restart this test\n");
    } else if (error.code === "ETIMEDOUT" || error.code === "ECONNRESET") {
      console.log("🔧 TROUBLESHOOTING: Connection Timeout");
      console.log("This error suggests network connectivity issues:");
      console.log("1. Check your internet connection");
      console.log("2. Verify firewall is not blocking port 587");
      console.log("3. Try using port 465 with secure: true\n");
    } else if (error.code === "ENOTFOUND") {
      console.log("🔧 TROUBLESHOOTING: DNS Resolution Error");
      console.log("Cannot resolve smtp.gmail.com:");
      console.log("1. Check your internet connection");
      console.log("2. Verify DNS settings");
      console.log("3. Try using a different network\n");
    }

    return { success: false, error };
  }
}

// Send test email
async function sendTestEmail(transporter) {
  console.log("📧 Sending test email...");

  const testEmail = {
    from: {
      name: process.env.EMAIL_FROM_NAME || "CloudMart Test",
      address: process.env.EMAIL_FROM_ADDRESS || process.env.EMAIL_USER,
    },
    to: process.env.EMAIL_USER, // Send to yourself for testing
    subject: "CloudMart Gmail Test - Success! 🎉",
    text: "Congratulations! Your Gmail SMTP configuration is working correctly.",
    html: `
            <h2>🎉 Gmail Configuration Test Successful!</h2>
            <p>Your CloudMart notification service is now properly configured to send emails via Gmail.</p>
            <hr>
            <p><small>
                <strong>Configuration Details:</strong><br>
                Host: ${process.env.EMAIL_HOST || "smtp.gmail.com"}<br>
                Port: ${process.env.EMAIL_PORT || "587"}<br>
                User: ${process.env.EMAIL_USER}<br>
                Timestamp: ${new Date().toISOString()}
            </small></p>
        `,
  };

  try {
    const info = await transporter.sendMail(testEmail);

    console.log("✅ Test email sent successfully!");
    console.log(`📮 Message ID: ${info.messageId}`);
    console.log(`📬 Check your inbox at: ${process.env.EMAIL_USER}\n`);

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.log("❌ Failed to send test email");
    console.log(`Error: ${error.message}\n`);

    if (
      error.message.includes("rate limit") ||
      error.message.includes("quota")
    ) {
      console.log("🔧 TROUBLESHOOTING: Rate Limit or Quota Exceeded");
      console.log("Gmail has daily sending limits:");
      console.log("- Free accounts: 500 emails/day");
      console.log("- Google Workspace: Higher limits available");
      console.log("Wait 24 hours or upgrade your account\n");
    }

    return { success: false, error };
  }
}

// Main test function
async function runGmailTest() {
  try {
    console.log("Starting Gmail configuration test...\n");

    // Step 1: Check environment variables
    if (!checkEnvironmentVariables()) {
      process.exit(1);
    }

    // Step 2: Validate email format
    const email = process.env.EMAIL_USER;
    if (!validateEmailFormat(email)) {
      console.log("❌ Invalid email format in EMAIL_USER");
      console.log(`Current value: ${email}`);
      console.log("Please provide a valid email address\n");
      process.exit(1);
    }

    // Step 3: Test SMTP connection
    const connectionResult = await testGmailConnection();
    if (!connectionResult.success) {
      console.log("❌ Gmail connection test failed");
      console.log("Please fix the connection issues before proceeding\n");
      process.exit(1);
    }

    // Step 4: Send test email (optional)
    const sendTest =
      process.argv.includes("--send-email") || process.argv.includes("-s");
    if (sendTest) {
      const emailResult = await sendTestEmail(connectionResult.transporter);
      if (!emailResult.success) {
        console.log("⚠️  Connection works but sending failed");
        console.log("This might be a temporary issue or rate limiting\n");
      }
    } else {
      console.log(
        "💡 To send a test email, run: node test-gmail.js --send-email\n",
      );
    }

    // Step 5: Final summary
    console.log("🎉 Gmail Configuration Test Complete!");
    console.log(
      "Your notification service should now work properly with Gmail.\n",
    );

    console.log("Next steps:");
    console.log("1. Start your notification service: npm run dev");
    console.log("2. Monitor the logs for any issues");
    console.log("3. Test with actual notifications from your application\n");

    process.exit(0);
  } catch (error) {
    console.error("💥 Unexpected error during testing:");
    console.error(error);
    process.exit(1);
  }
}

// Handle command line arguments
if (require.main === module) {
  // Show help
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("CloudMart Gmail Configuration Test");
    console.log("\nUsage:");
    console.log("  node test-gmail.js              # Test connection only");
    console.log(
      "  node test-gmail.js --send-email # Test connection and send email",
    );
    console.log("  node test-gmail.js --help       # Show this help\n");

    console.log("Environment variables required:");
    console.log("  EMAIL_USER     - Your Gmail address");
    console.log("  EMAIL_PASSWORD - Your Gmail App Password (16 characters)\n");

    console.log(
      "Make sure these are set in your .env file before running the test.\n",
    );
    process.exit(0);
  }

  // Run the test
  runGmailTest();
}

module.exports = {
  checkEnvironmentVariables,
  validateEmailFormat,
  testGmailConnection,
  sendTestEmail,
  runGmailTest,
};
