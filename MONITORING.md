# 📊 CloudMart Monitoring & Observability Guide

This guide provides comprehensive documentation for the CloudMart monitoring and observability stack, designed for production-ready microservices monitoring.

## 🏗️ Monitoring Architecture

CloudMart implements a multi-layered monitoring approach:

```
┌─────────────────────────────────────────────────────────────┐
│                    Monitoring Stack                         │
├─────────────────────────────────────────────────────────────┤
│  📊 Grafana (Dashboards) │ 🚨 AlertManager (Alerts)        │
│  📈 Prometheus (Metrics) │ 🔍 Jaeger (Tracing)            │
│  📝 Loki (Logs)         │ 🔎 Elasticsearch (Search)       │
└─────────────────────────────────────────────────────────────┘
           ▲                           ▲
           │                           │
┌──────────┴───────────┐    ┌──────────┴───────────┐
│   Infrastructure     │    │   Application        │
│   Exporters          │    │   Services           │
├──────────────────────┤    ├──────────────────────┤
│ • Node Exporter      │    │ • API Gateway        │
│ • cAdvisor          │    │ • User Service       │
│ • PostgreSQL Exp    │    │ • Product Service    │
│ • Redis Exporter    │    │ • Order Service      │
│ • RabbitMQ Exp      │    │ • Payment Service    │
└──────────────────────┘    └──────────────────────┘
```

## 🚀 Quick Start

### 1. Start Monitoring Stack

```bash
# Start all monitoring services
npm run monitoring:up

# Verify services are running
npm run monitoring:status

# Check service logs
npm run monitoring:logs
```

### 2. Access Monitoring Interfaces

| Service | URL | Credentials | Purpose |
|---------|-----|-------------|---------|
| **Grafana** | http://localhost:3001 | admin/cloudmart123 | Dashboards & Visualization |
| **Prometheus** | http://localhost:9090 | - | Metrics & Queries |
| **Jaeger** | http://localhost:16686 | - | Distributed Tracing |
| **AlertManager** | http://localhost:9093 | - | Alert Management |
| **Kibana** | http://localhost:5601 | - | Log Analytics |
| **MailHog** | http://localhost:8025 | - | Email Testing |

### 3. Verify Metrics Collection

```bash
# Check Prometheus targets
curl http://localhost:9090/api/v1/targets

# Test metrics endpoints
curl http://localhost:3000/metrics  # API Gateway
curl http://localhost:3001/metrics  # User Service
curl http://localhost:9100/metrics  # Node Exporter
```

## 📈 Available Dashboards

### System Overview Dashboards

#### 🏠 CloudMart System Overview
**Purpose**: High-level system health and performance
**Metrics**: 
- Service availability and response times
- Request rates and error rates
- System resource utilization
- Database and cache performance

**Key Panels**:
- Service Health Status
- Request Rate Timeline
- Error Rate Heatmap
- Response Time Percentiles

#### 🏗️ CloudMart Infrastructure
**Purpose**: Infrastructure component monitoring
**Metrics**:
- PostgreSQL performance and connections
- Redis memory usage and command stats
- RabbitMQ queue lengths and throughput
- Docker container resource usage

### Service-Specific Dashboards

#### 🌐 CloudMart API Gateway
**Purpose**: API Gateway performance and routing metrics
**Metrics**:
- Request routing and proxy performance
- Authentication success/failure rates
- Rate limiting statistics
- CORS request handling

#### 💳 CloudMart Payment Processing
**Purpose**: Payment transaction monitoring
**Metrics**:
- Stripe payment success/failure rates
- Payment processing times
- Transaction volume and revenue
- Refund and chargeback rates

#### 📦 CloudMart Order Management
**Purpose**: Order lifecycle monitoring
**Metrics**:
- Order creation and processing times
- Order status distribution
- Inventory impact tracking
- Customer order patterns

### Business Intelligence Dashboards

#### 💼 CloudMart Business Metrics
**Purpose**: Business KPI monitoring
**Metrics**:
- Revenue and transaction volume
- Customer acquisition and retention
- Product performance analytics
- Geographic distribution

#### 🛡️ CloudMart Security Monitoring
**Purpose**: Security event tracking
**Metrics**:
- Authentication failures and patterns
- Suspicious activity detection
- Rate limiting violations
- Security alert correlation

## 🚨 Alerting System

### Alert Categories

#### 🔴 Critical Alerts (Immediate Response)
- **Service Outages**: Any service completely down
- **Database Failures**: PostgreSQL connection issues
- **Payment Failures**: High payment error rates (>5%)
- **Security Breaches**: Multiple failed authentication attempts

```yaml
# Example Critical Alert Rule
- alert: CloudMartServiceDown
  expr: up{job=~".*-service"} == 0
  for: 30s
  labels:
    severity: critical
  annotations:
    summary: "Service {{ $labels.job }} is down"
```

#### 🟡 Warning Alerts (Monitor & Plan)
- **High Latency**: 95th percentile > 2 seconds
- **Resource Usage**: CPU/Memory > 80%
- **Queue Buildup**: RabbitMQ messages > 1000
- **Cache Issues**: Redis memory > 90%

#### 🔵 Info Alerts (Informational)
- **Deployment Events**: Service restarts
- **Scaling Events**: Container starts/stops
- **Business Metrics**: Daily/Weekly reports

### Alert Routing

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   Prometheus    │───▶│  AlertManager   │───▶│  Notifications  │
│   (Rules)       │    │   (Routing)     │    │   (Channels)    │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                                │
                                ▼
                       ┌─────────────────┐
                       │   • Email       │
                       │   • Slack       │
                       │   • PagerDuty   │
                       │   • Webhook     │
                       └─────────────────┘
```

### Notification Channels

#### Development Environment
```yaml
# Email (MailHog for testing)
receivers:
  - name: 'critical-alerts'
    email_configs:
      - to: 'ops-critical@cloudmart.com'
        subject: '🚨 CRITICAL: {{ .GroupLabels.alertname }}'
```

#### Production Environment
```yaml
# Slack Integration
receivers:
  - name: 'slack-critical'
    slack_configs:
      - api_url: 'YOUR_SLACK_WEBHOOK_URL'
        channel: '#alerts-critical'
        title: 'CloudMart Critical Alert'
```

## 📝 Log Management

### Log Collection Architecture

```
Application Services ──▶ Promtail ──▶ Loki ──▶ Grafana
       │                                │
       └──────────────────────────────▶ Elasticsearch ──▶ Kibana
```

### Log Levels and Structure

#### Application Logs
```json
{
  "timestamp": "2024-01-15T10:30:00Z",
  "level": "INFO",
  "service": "user-service",
  "request_id": "req-123456",
  "user_id": "user-789",
  "message": "User login successful",
  "metadata": {
    "ip": "192.168.1.100",
    "user_agent": "Mozilla/5.0..."
  }
}
```

#### Error Logs
```json
{
  "timestamp": "2024-01-15T10:31:00Z",
  "level": "ERROR",
  "service": "payment-service",
  "request_id": "req-123457",
  "error": {
    "code": "PAYMENT_FAILED",
    "message": "Stripe payment declined",
    "stack": "Error: Payment failed at..."
  }
}
```

### Log Queries

#### Loki Queries (LogQL)
```logql
# All errors in the last hour
{service=~".*-service"} |= "ERROR" | json

# Payment failures
{service="payment-service"} | json | error_code="PAYMENT_FAILED"

# High latency requests
{service="api-gateway"} | json | duration > 2000
```

#### Elasticsearch Queries
```json
{
  "query": {
    "bool": {
      "must": [
        { "term": { "level": "ERROR" }},
        { "range": { "timestamp": { "gte": "now-1h" }}}
      ]
    }
  }
}
```

## 🔍 Distributed Tracing

### Jaeger Integration

CloudMart services support OpenTracing with Jaeger for request flow visualization.

#### Trace Structure
```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   API Gateway   │───▶│   User Service  │───▶│   Database      │
│   (Root Span)   │    │   (Child Span)  │    │   (Child Span)  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

#### Sample Trace Data
```json
{
  "traceID": "trace-123456",
  "spanID": "span-789012",
  "operationName": "POST /api/users/login",
  "startTime": 1642248600000000,
  "duration": 150000,
  "tags": {
    "http.method": "POST",
    "http.url": "/api/users/login",
    "user.id": "user-789"
  }
}
```

### Common Tracing Patterns

#### Authentication Flow Trace
```
API Gateway → User Service → PostgreSQL → Redis
    ↓              ↓            ↓         ↓
   50ms          75ms         20ms      5ms
```

#### Order Processing Trace
```
API Gateway → Order Service → Payment Service → Stripe API
    ↓              ↓               ↓             ↓
   25ms          100ms           200ms        300ms
```

## 📊 Custom Metrics

### Business Metrics

#### Revenue Tracking
```javascript
// Revenue by service
const revenue = new client.Counter({
  name: 'revenue_total',
  help: 'Total revenue in cents',
  labelNames: ['currency', 'payment_method']
});

revenue.inc({ currency: 'USD', payment_method: 'stripe' }, 2499);
```

#### User Activity
```javascript
// Active users
const activeUsers = new client.Gauge({
  name: 'active_users_current',
  help: 'Currently active users',
  labelNames: ['service']
});
```

### Service Metrics

#### API Performance
```javascript
// Request duration histogram
const requestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.1, 0.5, 1, 2, 5, 10]
});
```

## 🔧 Configuration Management

### Prometheus Configuration

#### Service Discovery
```yaml
scrape_configs:
  - job_name: 'cloudmart-services'
    static_configs:
      - targets: 
        - 'api-gateway:3000'
        - 'user-service:3001'
        - 'product-service:3002'
    metrics_path: /metrics
    scrape_interval: 15s
```

#### Recording Rules
```yaml
groups:
  - name: cloudmart.rules
    rules:
      - record: cloudmart:request_rate_5m
        expr: rate(http_requests_total[5m])
      
      - record: cloudmart:error_rate_5m
        expr: rate(http_requests_total{status=~"5.."}[5m])
```

### Grafana Configuration

#### Data Source Provisioning
```yaml
apiVersion: 1
datasources:
  - name: Prometheus
    type: prometheus
    url: http://prometheus:9090
    isDefault: true
```

#### Dashboard Variables
```json
{
  "templating": {
    "list": [
      {
        "name": "service",
        "type": "query",
        "query": "label_values(up, job)"
      }
    ]
  }
}
```

## 🛠️ Operational Procedures

### Daily Operations

#### Morning Health Check
```bash
#!/bin/bash
# Daily monitoring health check script

echo "🌅 CloudMart Daily Health Check"
echo "================================"

# Check monitoring services
npm run monitoring:status

# Verify Prometheus targets
curl -s http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | select(.health != "up")'

# Check for active alerts
curl -s http://localhost:9093/api/v1/alerts | jq '.data[] | select(.status.state == "firing")'

# Grafana dashboard health
curl -s http://localhost:3001/api/health
```

#### Weekly Maintenance
```bash
#!/bin/bash
# Weekly monitoring maintenance

# Clean up old metrics data (beyond retention)
docker exec cloudmart-prometheus prometheus --storage.tsdb.retention.time=7d

# Backup Grafana dashboards
curl -s http://admin:cloudmart123@localhost:3001/api/search | \
  jq -r '.[] | .uid' | \
  while read uid; do
    curl -s http://admin:cloudmart123@localhost:3001/api/dashboards/uid/$uid > "backup-$uid.json"
  done

# Check log storage usage
du -sh /var/lib/docker/volumes/cloudmart_loki_data
```

### Troubleshooting Guide

#### Service Discovery Issues
```bash
# Check if services are exposing metrics
curl http://localhost:3000/metrics | head -20

# Verify Prometheus can scrape
curl http://localhost:9090/api/v1/targets | jq '.data.activeTargets[]'

# Check network connectivity
docker network ls | grep cloudmart
```

#### Missing Metrics
```bash
# Verify metric registration
curl -s http://localhost:3000/metrics | grep "http_requests_total"

# Check service logs for errors
docker logs cloudmart-api-gateway | grep -i error

# Validate Prometheus configuration
docker exec cloudmart-prometheus promtool check config /etc/prometheus/prometheus.yml
```

#### Dashboard Issues
```bash
# Check Grafana logs
docker logs cloudmart-grafana | tail -50

# Verify data source connection
curl -s http://admin:cloudmart123@localhost:3001/api/datasources

# Test dashboard queries
curl -s http://localhost:9090/api/v1/query?query=up
```

## 🔒 Security Considerations

### Monitoring Security

#### Network Security
- Monitoring services on isolated network
- No external exposure of sensitive endpoints
- TLS encryption for production deployments

#### Access Control
```yaml
# Grafana LDAP/OAuth configuration
auth.ldap:
  enabled: true
  config_file: /etc/grafana/ldap.toml

auth.generic_oauth:
  enabled: true
  client_id: cloudmart-grafana
  client_secret: ${GF_AUTH_OAUTH_CLIENT_SECRET}
```

#### Data Retention
```yaml
# Prometheus retention policy
storage:
  tsdb:
    retention.time: 15d
    retention.size: 10GB

# Loki retention
limits_config:
  retention_period: 336h  # 14 days
```

## 📚 Best Practices

### Metric Design
1. **Use Consistent Naming**: Follow Prometheus naming conventions
2. **Appropriate Cardinality**: Avoid high-cardinality labels
3. **Business Context**: Include business-relevant dimensions
4. **SLI/SLO Alignment**: Metrics should support SLA monitoring

### Dashboard Design
1. **Top-Down Approach**: Start with high-level overview
2. **Actionable Information**: Every panel should drive action
3. **Consistent Time Ranges**: Use template variables
4. **Performance Optimization**: Limit query complexity

### Alert Design
1. **Symptom-Based**: Alert on user-facing issues
2. **Actionable**: Every alert should have a clear response
3. **Avoid Noise**: Set appropriate thresholds and timing
4. **Escalation Paths**: Define clear escalation procedures

## 🚀 Production Deployment

### Scaling Considerations
```yaml
# Production Prometheus scaling
prometheus:
  resources:
    limits:
      cpu: 2000m
      memory: 4Gi
    requests:
      cpu: 1000m
      memory: 2Gi
  
  storage:
    size: 100Gi
    class: fast-ssd
```

### High Availability
```yaml
# Prometheus HA configuration
prometheus:
  replicas: 2
  replicaExternalLabelName: "replica"
  
alertmanager:
  replicas: 3
  cluster:
    enabled: true
```

### Backup Strategy
```bash
# Automated backup script
#!/bin/bash
DATE=$(date +%Y%m%d)

# Backup Prometheus data
docker run --rm -v prometheus_data:/data -v $(pwd):/backup \
  ubuntu tar czf /backup/prometheus-$DATE.tar.gz /data

# Backup Grafana dashboards and config
curl -s http://admin:cloudmart123@localhost:3001/api/search | \
  jq -r '.[] | .uid' | \
  xargs -I {} curl -s http://admin:cloudmart123@localhost:3001/api/dashboards/uid/{} \
  > grafana-dashboards-$DATE.json
```

## 📞 Support & Resources

### Documentation Links
- [Prometheus Documentation](https://prometheus.io/docs/)
- [Grafana Documentation](https://grafana.com/docs/)
- [Jaeger Documentation](https://www.jaegertracing.io/docs/)
- [Loki Documentation](https://grafana.com/docs/loki/)

### Common Issues & Solutions
- **High Memory Usage**: Increase retention settings or add more storage
- **Missing Metrics**: Check service discovery and network connectivity
- **Slow Dashboards**: Optimize queries and reduce time ranges
- **Alert Fatigue**: Review and tune alert thresholds

### Community Resources
- [CloudMart Monitoring Discussions](https://github.com/cloudmart/discussions)
- [Prometheus Community](https://prometheus.io/community/)
- [Grafana Community](https://community.grafana.com/)

---

**🎯 This monitoring setup provides production-ready observability for CloudMart's microservices architecture with comprehensive metrics, logging, tracing, and alerting capabilities.**