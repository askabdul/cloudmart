# Mailgun Setup Guide for CloudMart Notification Service

This guide will walk you through setting up Mailgun for the CloudMart notification service email functionality.

## Why Mailgun?

- 🚀 **Production-ready** - Excellent deliverability and reliability
- 📧 **Free tier** - 5,000 emails/month for 3 months, then 1,000 emails/month
- 🛠️ **Developer-friendly** - Simple API and SMTP setup
- 📊 **Analytics** - Track opens, clicks, bounces, and more
- 🌍 **Global infrastructure** - Fast email delivery worldwide
- 💳 **Pay-as-you-scale** - Cost-effective pricing as you grow

## Step-by-Step Setup

### Step 1: Create Mailgun Account

1. **Go to Mailgun**: https://www.mailgun.com/
2. **Click "Start sending"** or **"Sign up"**
3. **Choose "For sending"** option
4. **Fill out the registration form**:
   - Use your real information
   - Choose a strong password
   - Verify your email address
5. **Complete phone verification** if required
6. **Skip the payment method** for now (free tier available)

### Step 2: Access Your Dashboard

1. **Log in** to your Mailgun account
2. **Go to the Dashboard**: https://app.mailgun.com/
3. **You'll see your sandbox domain** automatically created
   - Format: `sandboxXXXXXXXX.mailgun.org`
   - This is perfect for development and testing

### Step 3: Get Your SMTP Credentials

1. **Click on "Sending"** in the left sidebar
2. **Click on "Domains"**
3. **Click on your sandbox domain**
4. **Scroll down to find "SMTP Credentials"** section

You'll see something like:
```
SMTP hostname: smtp.mailgun.org
Port: 587 (or 25, 465, 2525)
Username: postmaster@sandbox1234567890abcdef.mailgun.org
Password: a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6
```

**Copy these credentials** - you'll need them for configuration.

### Step 4: Configure Your .env File

Create or update your `.env` file in the notification service directory:

```env
# Mailgun SMTP Configuration
EMAIL_SERVICE=
EMAIL_HOST=smtp.mailgun.org
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=postmaster@sandbox1234567890abcdef.mailgun.org
EMAIL_PASSWORD=your-mailgun-password
EMAIL_FROM_NAME=CloudMart
EMAIL_FROM_ADDRESS=noreply@sandbox1234567890abcdef.mailgun.org

# Other required settings
PORT=3007
HOST=localhost
NODE_ENV=development
FEATURE_EMAIL=true

# RabbitMQ Configuration
RABBITMQ_URL=amqp://localhost:5672
RABBITMQ_EXCHANGE=cloudmart-notifications
EMAIL_QUEUE=email-notifications
```

**Important Notes:**
- Replace `sandbox1234567890abcdef.mailgun.org` with your actual sandbox domain
- Replace `your-mailgun-password` with your actual SMTP password
- Use your sandbox domain as the FROM address for testing

### Step 5: Test Your Configuration

Run the test script to verify everything works:

```bash
cd services/notification-service
node test-gmail.js
```

You should see:
```
✅ Gmail SMTP connection successful!
🎉 Gmail Configuration Test Complete!
```

To send a test email:
```bash
node test-gmail.js --send-email
```

### Step 6: Check Your Mailgun Logs

1. **Go back to your Mailgun dashboard**
2. **Click on "Sending" → "Logs"**
3. **You should see your test email** in the logs
4. **Check the status** - it should show as "Delivered" or "Accepted"

## Sandbox Domain Limitations

### What Works with Sandbox Domain:
- ✅ Send emails to **authorized recipients only**
- ✅ Test email functionality
- ✅ View detailed logs and analytics
- ✅ Up to 300 emails/day
- ✅ Perfect for development and testing

### Sandbox Restrictions:
- ❌ Can only send to **pre-authorized email addresses**
- ❌ Cannot send to arbitrary email addresses
- ❌ Not suitable for production with real users

### Adding Authorized Recipients

To test emails with your sandbox domain:

1. **Go to your Mailgun dashboard**
2. **Click on your sandbox domain**
3. **Scroll to "Authorized Recipients"**
4. **Add email addresses** you want to test with
5. **Click "Save Recipient"**

These emails will receive your test messages.

## Setting Up Custom Domain (Production)

For production use, you'll need your own domain:

### Step 1: Add Your Domain

1. **Go to "Sending" → "Domains"**
2. **Click "Add New Domain"**
3. **Enter your domain** (e.g., `mail.yourcompany.com`)
4. **Choose your region** (US or EU)
5. **Click "Add Domain"**

### Step 2: Verify Domain Ownership

Mailgun will provide DNS records to add:

1. **Copy the TXT record**
2. **Add it to your domain's DNS settings**
3. **Wait for verification** (can take up to 48 hours)

### Step 3: Update DNS for Email Delivery

Add these DNS records to your domain:

```
Type: MX
Name: mail.yourcompany.com
Value: mxa.mailgun.org (priority 10)
       mxb.mailgun.org (priority 10)

Type: TXT
Name: mail.yourcompany.com
Value: v=spf1 include:mailgun.org ~all

Type: TXT
Name: _dmarc.mail.yourcompany.com
Value: v=DMARC1; p=none;

Type: CNAME
Name: email.mail.yourcompany.com
Value: mailgun.org
```

### Step 4: Update Configuration

Once your domain is verified, update your `.env`:

```env
EMAIL_USER=noreply@mail.yourcompany.com
EMAIL_FROM_ADDRESS=noreply@mail.yourcompany.com
```

## Testing Email Functionality

### Basic Connection Test
```bash
node test-gmail.js
```

### Send Test Email
```bash
node test-gmail.js --send-email
```

### API Test (Alternative)
```bash
curl -X POST http://localhost:3007/api/v1/notifications/email \
  -H "Content-Type: application/json" \
  -d '{
    "to": "test@example.com",
    "subject": "Test from CloudMart",
    "text": "This is a test email via Mailgun",
    "html": "<h1>Test Email</h1><p>This is a test email via Mailgun</p>"
  }'
```

## Mailgun Dashboard Features

### Logs
- **View all email activity**
- **Track delivery status**
- **See bounce and complaint rates**
- **Debug delivery issues**

### Analytics
- **Delivery rates**
- **Open and click tracking**
- **Geographic data**
- **Time-based analytics**

### Suppressions
- **Manage bounced emails**
- **Handle complaints and unsubscribes**
- **Maintain sender reputation**

## Environment-Specific Configuration

### Development (.env.development)
```env
# Use sandbox domain for development
EMAIL_HOST=smtp.mailgun.org
EMAIL_USER=postmaster@sandbox1234567890abcdef.mailgun.org
EMAIL_FROM_ADDRESS=test@sandbox1234567890abcdef.mailgun.org
```

### Production (.env.production)
```env
# Use custom domain for production
EMAIL_HOST=smtp.mailgun.org
EMAIL_USER=noreply@mail.yourcompany.com
EMAIL_FROM_ADDRESS=noreply@mail.yourcompany.com
```

## Troubleshooting

### Common Issues

#### 1. Authentication Error (535)
**Error**: `Invalid login: 535 Authentication failed`

**Solutions**:
- Verify your SMTP username and password are correct
- Check that you're using the right sandbox domain
- Ensure your account is active and verified

#### 2. Domain Not Found (550)
**Error**: `Domain not found or not configured`

**Solutions**:
- Verify your domain is added to Mailgun
- Check DNS records are properly configured
- Wait for DNS propagation (up to 48 hours)

#### 3. Recipient Not Authorized (403)
**Error**: `Forbidden: Recipient not authorized`

**Solutions**:
- Add recipient email to authorized recipients list (sandbox)
- Verify your custom domain (production)
- Check that the recipient email is valid

#### 4. Rate Limiting (429)
**Error**: `Too many requests`

**Solutions**:
- Reduce sending frequency
- Upgrade your Mailgun plan
- Implement proper rate limiting in your app

### Debug Steps

1. **Check Mailgun Logs**:
   - Go to Sending → Logs
   - Look for error messages
   - Verify delivery status

2. **Test SMTP Connection**:
   ```bash
   node test-gmail.js
   ```

3. **Verify DNS Settings** (for custom domains):
   ```bash
   dig MX mail.yourcompany.com
   dig TXT mail.yourcompany.com
   ```

4. **Check Account Status**:
   - Ensure account is not suspended
   - Verify billing information (if applicable)
   - Check for any account notifications

## Pricing and Limits

### Free Tier (Sandbox)
- **300 emails/day** via SMTP
- **Sandbox domain** only
- **Basic analytics**
- **Email logs**

### Paid Plans
- **Foundation**: $35/month (50k emails)
- **Growth**: $80/month (100k emails)
- **Scale**: Custom pricing
- **Custom domains**
- **Advanced features**

### SMTP vs API
- **SMTP**: What we're using, works with any email library
- **API**: More features but requires Mailgun-specific code
- **Both count** toward your monthly limit

## Security Best Practices

### 1. Protect Your Credentials
```env
# Never commit these to version control
EMAIL_PASSWORD=your-actual-password
```

### 2. Use Environment Variables
```javascript
// Good: Use environment variables
const password = process.env.EMAIL_PASSWORD;

// Bad: Hard-code credentials
const password = 'your-password-here';
```

### 3. Implement Rate Limiting
```javascript
// Limit email sending in your application
const rateLimit = {
  maxEmails: 100,
  perHour: true
};
```

### 4. Monitor Your Account
- **Set up billing alerts**
- **Monitor bounce rates**
- **Watch for unusual activity**

## Production Checklist

Before going live with Mailgun:

- [ ] **Custom domain** added and verified
- [ ] **DNS records** properly configured
- [ ] **DKIM authentication** enabled
- [ ] **SPF records** set up
- [ ] **DMARC policy** configured
- [ ] **Bounce handling** implemented
- [ ] **Rate limiting** in place
- [ ] **Monitoring** and alerting set up
- [ ] **Billing** and limits understood
- [ ] **Email templates** designed and tested

## Getting Help

### Mailgun Resources
- **Documentation**: https://documentation.mailgun.com/
- **Support**: Available through dashboard
- **Status Page**: https://status.mailgun.com/
- **Community**: Stack Overflow with `mailgun` tag

### CloudMart Resources
- **Test Script**: `node test-gmail.js --help`
- **Configuration Guide**: This document
- **Email Service**: `src/services/emailService.ts`
- **Logs**: Check notification service logs for details

## Next Steps

1. **Start your notification service**:
   ```bash
   npm run dev
   ```

2. **Monitor the logs** for successful email sending

3. **Test with your application** by triggering notifications

4. **Set up monitoring** for production deployment

5. **Consider upgrading** to a paid plan when ready for production

---

🎉 **Congratulations!** Your CloudMart notification service is now configured with Mailgun and ready to send reliable emails.