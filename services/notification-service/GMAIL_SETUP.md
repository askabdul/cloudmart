# Email Configuration Guide for CloudMart Notification Service

This guide will help you configure email services for the CloudMart notification service. Choose between Gmail, Mailtrap (recommended for development), or other email providers.

## 🚨 Common Error: 535-5.7.8 Username and Password not accepted

If you're seeing this error:
```
Email transporter verification failed {"error":"Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to 535 5.7.8 https://support.google.com/mail/?p=BadCredentials"}
```

This means you're using incorrect credentials. Follow the steps below to fix it.

## Email Service Options

### 🚀 Mailtrap (Recommended for Development)
- **Perfect for development and testing**
- Catches emails without sending them to real recipients
- Free tier available
- No 2FA or authentication hassles
- Built-in email testing and debugging tools

### 📧 Gmail (For Production with Personal Account)
- Requires 2FA and App Passwords
- More complex setup
- Good for small-scale production use

### 🏢 SendGrid/Mailgun/SES (For Production)
- Professional email services
- Better deliverability and features
- Recommended for production applications

---

## Option 1: Mailtrap Setup (Recommended)

### Prerequisites
- Mailtrap account (free at https://mailtrap.io)

### Step-by-Step Mailtrap Setup

1. **Create Mailtrap Account**
   - Go to https://mailtrap.io/
   - Sign up for a free account
   - Verify your email address

2. **Create an Inbox**
   - Click "Add Inbox" or use the default inbox
   - Give it a name like "CloudMart Development"

3. **Get SMTP Credentials**
   - Click on your inbox
   - Go to "SMTP Settings"
   - Select "Nodemailer" from the integrations dropdown
   - Copy the credentials

4. **Configure Environment Variables**

Edit your `.env` file:

```env
# Mailtrap Configuration (Development)
EMAIL_SERVICE=
EMAIL_HOST=smtp.mailtrap.io
EMAIL_PORT=2525
EMAIL_SECURE=false
EMAIL_USER=your_mailtrap_username
EMAIL_PASSWORD=your_mailtrap_password
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@cloudmart.com
```

5. **Test Configuration**
```bash
node test-gmail.js --send-email
```

You should see the test email in your Mailtrap inbox!

---

## Option 2: Gmail Setup (Complex but Free)

### Prerequisites

- A Gmail account
- Two-factor authentication (2FA) **MUST** be enabled on your Gmail account
- App Password generated (NOT your regular Gmail password)

### Step-by-Step Gmail Setup

### 1. Enable Two-Factor Authentication (REQUIRED)

⚠️ **This is mandatory - App Passwords won't work without 2FA**

1. Go to your [Google Account Security](https://myaccount.google.com/security)
2. Click on "Security" in the left sidebar
3. Under "Signing in to Google", click on "2-Step Verification"
4. Follow the prompts to enable 2FA if not already enabled
5. **Verify 2FA is working** by signing out and back in

### 2. Generate App Password (CRITICAL)

⚠️ **You CANNOT use your regular Gmail password for SMTP**

1. Go to [Google App Passwords](https://myaccount.google.com/apppasswords)
2. You may need to sign in again
3. Select "Mail" from the "Select app" dropdown
4. Select "Other (custom name)" from the "Select device" dropdown
5. Enter "CloudMart Notification Service" as the custom name
6. Click "Generate"
7. **Copy the 16-character password** (it will look like: `abcd efgh ijkl mnop`)
8. **Save this password immediately** - you won't see it again

### 3. Configure Environment Variables

Edit your `.env` file in the notification service directory:

```env
# Email Configuration - CRITICAL: Use App Password, not regular password
EMAIL_SERVICE=gmail
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your-gmail-address@gmail.com
EMAIL_PASSWORD=abcd efgh ijkl mnop
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@cloudmart.com
```

**🔑 Critical Notes:**
- Replace `your-gmail-address@gmail.com` with your actual Gmail address
- Replace `abcd efgh ijkl mnop` with the 16-character app password (keep the spaces)
- **NEVER use your regular Gmail password**
- **NEVER use quotes around the password in .env**

### 4. Test Configuration

Run the configuration test:

```bash
cd services/notification-service
npm run test:config
```

Or manually test:

```bash
node -e "
require('dotenv').config();
const { validateConfig } = require('./src/config/config.ts');
validateConfig();
console.log('✅ Gmail configuration is valid');
"
```

### 5. Start the Service

```bash
npm run dev
```

You should see:
```
✅ Configuration validation passed
🚀 Notification Service started successfully
📧 Email service initialized
```

## Alternative Email Providers

### Using Outlook/Hotmail

```env
EMAIL_SERVICE=hotmail
EMAIL_HOST=smtp-mail.outlook.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your-email@outlook.com
EMAIL_PASSWORD=your-app-password
```

### Using Custom SMTP

```env
EMAIL_SERVICE=
EMAIL_HOST=mail.yourdomain.com
EMAIL_PORT=587
EMAIL_SECURE=true
EMAIL_USER=noreply@yourdomain.com
EMAIL_PASSWORD=your-smtp-password
```

## Troubleshooting

### 🚨 Error: 535-5.7.8 Username and Password not accepted

**This is the most common error. Here's the exact fix:**

1. **Verify 2FA is enabled:**
   ```bash
   # Check if you can access App Passwords
   # If this link doesn't work, 2FA is not enabled
   open https://myaccount.google.com/apppasswords
   ```

2. **Generate a NEW App Password:**
   - Delete any existing App Password for CloudMart
   - Generate a fresh 16-character password
   - Copy it exactly as shown (with spaces)

3. **Update your .env file immediately:**
   ```env
   EMAIL_USER=youremail@gmail.com
   EMAIL_PASSWORD=abcd efgh ijkl mnop
   ```

4. **Restart the notification service:**
   ```bash
   cd services/notification-service
   npm run dev
   ```

5. **Verify it works:**
   You should see:
   ```
   ✅ Email transporter verified successfully
   ```

### Other Common Issues

1. **"Invalid login" error (general)**
   - Double-check the App Password is copied correctly
   - Ensure no extra spaces or characters in EMAIL_USER
   - Verify the Gmail account has 2FA enabled

2. **"EAUTH" authentication error**
   - Generate a completely new App Password
   - Make sure EMAIL_USER exactly matches your Gmail address
   - Try removing and re-adding 2FA, then generate new App Password

3. **Connection timeout**
   - Check firewall settings
   - Verify EMAIL_HOST=smtp.gmail.com and EMAIL_PORT=587
   - Try EMAIL_SECURE=true with PORT=465

4. **Rate limiting**
   - Gmail has sending limits (500 emails/day for free accounts)
   - Consider upgrading to Google Workspace for higher limits
   - Implement proper rate limiting in your application

### 🔍 Quick Diagnostic Commands

Test your configuration:
```bash
# Test Gmail SMTP connection
node -e "
const nodemailer = require('nodemailer');
require('dotenv').config();

const transporter = nodemailer.createTransporter({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASSWORD
  }
});

transporter.verify((error, success) => {
  if (error) {
    console.error('❌ Gmail SMTP failed:', error.message);
    process.exit(1);
  } else {
    console.log('✅ Gmail SMTP connection successful!');
    process.exit(0);
  }
});
"
```

### Testing Email Functionality

You can test email sending with this curl command:

```bash
curl -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Content-Type: application/json" \
  -d '{
    "to": "test@example.com",
    "subject": "Test Email",
    "text": "This is a test email from CloudMart",
    "html": "<h1>Test Email</h1><p>This is a test email from CloudMart</p>"
  }'
```

### Security Best Practices

1. **Never commit credentials**
   - Keep `.env` in `.gitignore`
   - Use environment variables in production
   - Rotate app passwords regularly

2. **Use dedicated email account**
   - Create a separate Gmail account for your application
   - Don't use personal Gmail accounts for production

3. **Monitor usage**
   - Enable Gmail activity monitoring
   - Set up alerts for unusual activity
   - Review sent emails regularly

## Production Considerations

### For Production Deployment

1. **Use environment variables instead of .env files**
2. **Consider transactional email services:**
   - SendGrid
   - Mailgun
   - Amazon SES
   - Postmark

3. **Implement proper error handling and retry logic**
4. **Set up monitoring and alerting**
5. **Configure email templates and branding**

### Example Production Environment Variables

```bash
# In your production environment
export EMAIL_SERVICE="gmail"
export EMAIL_HOST="smtp.gmail.com"
export EMAIL_PORT="587"
export EMAIL_SECURE="false"
export EMAIL_USER="notifications@yourcompany.com"
export EMAIL_PASSWORD="production-app-password"
export EMAIL_FROM_NAME="Your Company Name"
export EMAIL_FROM_ADDRESS="noreply@yourcompany.com"
```

## 🆘 Still Having Issues?

### Step-by-Step Diagnosis

1. **Check notification service logs:**
   ```bash
   cd services/notification-service
   npm run dev
   # Look for specific error messages
   ```

2. **Verify Gmail account settings:**
   - Confirm 2FA is enabled: https://myaccount.google.com/security
   - Confirm App Passwords are available: https://myaccount.google.com/apppasswords
   - Generate a fresh App Password

3. **Test configuration manually:**
   ```bash
   # Run the diagnostic command above
   # If it fails, your credentials are wrong
   ```

4. **Common mistakes to avoid:**
   - Using regular Gmail password instead of App Password
   - Adding quotes around password in .env file
   - Not enabling 2FA first
   - Copying App Password incorrectly (missing/extra characters)

### 🚨 Emergency Checklist

If nothing works, go through this checklist:

- [ ] 2FA is enabled on Gmail account
- [ ] App Password is generated (not regular password)
- [ ] EMAIL_USER matches exact Gmail address
- [ ] EMAIL_PASSWORD is 16-character app password with spaces
- [ ] No quotes around values in .env file
- [ ] Service restarted after .env changes
- [ ] No firewall blocking port 587

### Getting Help

If you've tried everything:

1. Check the notification service logs for detailed error messages
2. Verify your Gmail account settings and app password
3. Test with a simple email client first
4. Review Google's documentation on app passwords
5. Check the CloudMart documentation for additional troubleshooting
6. Try creating a new Gmail account specifically for this service

---

## Option 3: SendGrid Setup (Production)

### Prerequisites
- SendGrid account (free tier: 100 emails/day)

### Setup Steps

1. **Create SendGrid Account**
   - Go to https://sendgrid.com/
   - Sign up for free account
   - Verify your email

2. **Create API Key**
   - Go to Settings > API Keys
   - Click "Create API Key"
   - Choose "Full Access" or "Restricted Access"
   - Copy the API key

3. **Configure Environment Variables**

```env
# SendGrid Configuration
EMAIL_SERVICE=
EMAIL_HOST=smtp.sendgrid.net
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=apikey
EMAIL_PASSWORD=your_sendgrid_api_key
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@yourdomain.com
```

---

## Option 4: Mailgun Setup (Production)

### Prerequisites
- Mailgun account

### Setup Steps

1. **Create Mailgun Account**
   - Go to https://www.mailgun.com/
   - Sign up for account

2. **Get SMTP Credentials**
   - Go to Sending > Domain settings
   - Click on your domain
   - Find SMTP credentials

3. **Configure Environment Variables**

```env
# Mailgun Configuration
EMAIL_SERVICE=
EMAIL_HOST=smtp.mailgun.org
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=postmaster@your-domain.mailgun.org
EMAIL_PASSWORD=your_mailgun_password
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@yourdomain.com
```

---

## Option 5: Amazon SES Setup (Production)

### Prerequisites
- AWS account

### Setup Steps

1. **Set Up Amazon SES**
   - Go to AWS SES console
   - Verify your sending domain/email
   - Create SMTP credentials

2. **Configure Environment Variables**

```env
# Amazon SES Configuration
EMAIL_SERVICE=
EMAIL_HOST=email-smtp.us-east-1.amazonaws.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your_ses_smtp_username
EMAIL_PASSWORD=your_ses_smtp_password
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@yourdomain.com
```

---

## Quick Comparison

| Service | Best For | Free Tier | Setup Complexity | Deliverability |
|---------|----------|-----------|------------------|----------------|
| **Mailtrap** | Development/Testing | Yes (1000 emails) | Very Easy | N/A (testing only) |
| **Gmail** | Small Production | Yes (500/day) | Complex (2FA required) | Good |
| **SendGrid** | Production | Yes (100/day) | Easy | Excellent |
| **Mailgun** | Production | Yes (limited) | Easy | Excellent |
| **Amazon SES** | Production | Yes (limited) | Medium | Excellent |

---

## Testing Your Configuration

After configuring any service, test it:

```bash
# Test connection only
node test-gmail.js

# Test connection and send email
node test-gmail.js --send-email
```

---

## Production Recommendations

### For Development: Use Mailtrap
- Easy setup, no authentication issues
- Perfect for testing email templates and content
- View all emails in web interface

### For Production: Use SendGrid or Mailgun
- Better deliverability than Gmail
- Professional features (analytics, templates, etc.)
- Scalable pricing
- Better support for transactional emails

### Switch Between Services
You can easily switch between services by updating your `.env` file. No code changes needed!

## Additional Resources

- [Mailtrap Documentation](https://mailtrap.io/blog/nodemailer/)
- [SendGrid Node.js Guide](https://docs.sendgrid.com/for-developers/sending-email/nodejs-sdk-v3)
- [Mailgun Node.js Guide](https://documentation.mailgun.com/en/latest/quickstart-sending.html#send-via-smtp)
- [Amazon SES SMTP Guide](https://docs.aws.amazon.com/ses/latest/dg/send-email-smtp.html)
- [Google App Passwords Documentation](https://support.google.com/accounts/answer/185833)
- [Gmail SMTP Settings](https://support.google.com/mail/answer/7126229)
- [Nodemailer Gmail Configuration](https://nodemailer.com/usage/using-gmail/)
- [Google Workspace Email Limits](https://support.google.com/a/answer/166852)