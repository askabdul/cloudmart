import bcrypt from 'bcrypt';
import zxcvbn from 'zxcvbn';
import { config } from '../config/config';
import { logger } from './logger';

export interface PasswordStrength {
  score: number; // 0-4 (0 = very weak, 4 = very strong)
  feedback: {
    warning: string;
    suggestions: string[];
  };
  crackTime: string;
  isAcceptable: boolean;
}

export interface PasswordValidationResult {
  isValid: boolean;
  errors: string[];
  strength?: PasswordStrength;
}

class PasswordService {
  private readonly saltRounds: number;
  private readonly minLength: number;
  private readonly maxLength: number;
  private readonly requireUppercase: boolean;
  private readonly requireLowercase: boolean;
  private readonly requireNumbers: boolean;
  private readonly requireSpecialChars: boolean;
  private readonly forbiddenPasswords: string[];

  constructor() {
    this.saltRounds = config.security.bcryptRounds;
    this.minLength = config.validation.password.minLength;
    this.maxLength = config.validation.password.maxLength;
    this.requireUppercase = config.validation.password.requireUppercase;
    this.requireLowercase = config.validation.password.requireLowercase;
    this.requireNumbers = config.validation.password.requireNumbers;
    this.requireSpecialChars = config.validation.password.requireSpecialChars;
    this.forbiddenPasswords = config.validation.password.forbiddenPasswords;
  }

  /**
   * Hash a password using bcrypt
   */
  public async hashPassword(password: string): Promise<string> {
    try {
      const hash = await bcrypt.hash(password, this.saltRounds);
      logger.debug('Password hashed successfully');
      return hash;
    } catch (error) {
      logger.error('Failed to hash password', {
        error: error instanceof Error ? error.message : error,
      });
      throw new Error('Password hashing failed');
    }
  }

  /**
   * Compare a plain text password with a hashed password
   */
  public async comparePassword(plainPassword: string, hashedPassword: string): Promise<boolean> {
    try {
      const isMatch = await bcrypt.compare(plainPassword, hashedPassword);
      logger.debug('Password comparison completed', { isMatch });
      return isMatch;
    } catch (error) {
      logger.error('Failed to compare password', {
        error: error instanceof Error ? error.message : error,
      });
      throw new Error('Password comparison failed');
    }
  }

  /**
   * Validate password against requirements
   */
  public validatePassword(password: string, userInfo?: {
    email?: string;
    firstName?: string;
    lastName?: string;
  }): PasswordValidationResult {
    const errors: string[] = [];

    // Length validation
    if (password.length < this.minLength) {
      errors.push(`Password must be at least ${this.minLength} characters long`);
    }

    if (password.length > this.maxLength) {
      errors.push(`Password must not exceed ${this.maxLength} characters`);
    }

    // Character requirements
    if (this.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }

    if (this.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }

    if (this.requireNumbers && !/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }

    if (this.requireSpecialChars && !/[@$!%*?&]/.test(password)) {
      errors.push('Password must contain at least one special character (@$!%*?&)');
    }

    // Check against forbidden passwords
    const lowerPassword = password.toLowerCase();
    if (this.forbiddenPasswords.some(forbidden => lowerPassword.includes(forbidden.toLowerCase()))) {
      errors.push('Password contains forbidden words or patterns');
    }

    // Check against user information
    if (userInfo) {
      const userFields = [
        userInfo.email?.split('@')[0],
        userInfo.firstName,
        userInfo.lastName,
      ].filter(Boolean).map(field => field!.toLowerCase());

      const containsUserInfo = userFields.some(field =>
        field.length > 2 && lowerPassword.includes(field)
      );

      if (containsUserInfo) {
        errors.push('Password should not contain personal information');
      }
    }

    // Common patterns validation
    if (this.hasCommonPatterns(password)) {
      errors.push('Password contains common patterns that are easily guessable');
    }

    // Get password strength
    const strength = this.checkPasswordStrength(password, userInfo);

    return {
      isValid: errors.length === 0 && strength.isAcceptable,
      errors,
      strength,
    };
  }

  /**
   * Check password strength using zxcvbn
   */
  public checkPasswordStrength(password: string, userInfo?: {
    email?: string;
    firstName?: string;
    lastName?: string;
  }): PasswordStrength {
    // Prepare user inputs for zxcvbn
    const userInputs: string[] = [];
    if (userInfo) {
      if (userInfo.email) {
        userInputs.push(userInfo.email);
        userInputs.push(userInfo.email.split('@')[0]);
      }
      if (userInfo.firstName) userInputs.push(userInfo.firstName);
      if (userInfo.lastName) userInputs.push(userInfo.lastName);
    }

    const result = zxcvbn(password, userInputs);

    return {
      score: result.score,
      feedback: {
        warning: result.feedback.warning || '',
        suggestions: result.feedback.suggestions || [],
      },
      crackTime: this.formatCrackTime(result.crack_times_display.offline_slow_hashing_1e4_per_second),
      isAcceptable: result.score >= 2, // Minimum acceptable score
    };
  }

  /**
   * Generate a secure password
   */
  public generateSecurePassword(length: number = 12): string {
    const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const lowercase = 'abcdefghijklmnopqrstuvwxyz';
    const numbers = '0123456789';
    const specialChars = '@$!%*?&';

    let charset = '';
    let password = '';

    // Ensure at least one character from each required set
    if (this.requireUppercase) {
      charset += uppercase;
      password += uppercase[Math.floor(Math.random() * uppercase.length)];
    }

    if (this.requireLowercase) {
      charset += lowercase;
      password += lowercase[Math.floor(Math.random() * lowercase.length)];
    }

    if (this.requireNumbers) {
      charset += numbers;
      password += numbers[Math.floor(Math.random() * numbers.length)];
    }

    if (this.requireSpecialChars) {
      charset += specialChars;
      password += specialChars[Math.floor(Math.random() * specialChars.length)];
    }

    // Fill the rest randomly
    for (let i = password.length; i < length; i++) {
      password += charset[Math.floor(Math.random() * charset.length)];
    }

    // Shuffle the password
    return password.split('').sort(() => Math.random() - 0.5).join('');
  }

  /**
   * Generate multiple password suggestions
   */
  public generatePasswordSuggestions(count: number = 3): string[] {
    const suggestions: string[] = [];
    const lengths = [12, 14, 16];

    for (let i = 0; i < count; i++) {
      const length = lengths[i] || 12;
      suggestions.push(this.generateSecurePassword(length));
    }

    return suggestions;
  }

  /**
   * Check if password has been compromised (placeholder for future implementation)
   */
  public async isPasswordCompromised(password: string): Promise<boolean> {
    // This would integrate with services like HaveIBeenPwned API
    // For now, return false as a placeholder
    logger.debug('Password compromise check requested (not implemented)');
    return false;
  }

  /**
   * Generate password reset token
   */
  public generateResetToken(): string {
    const crypto = require('crypto');
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Generate email verification token
   */
  public generateVerificationToken(): string {
    const crypto = require('crypto');
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Check for common patterns in password
   */
  private hasCommonPatterns(password: string): boolean {
    const commonPatterns = [
      /^(.)\1{2,}$/, // Same character repeated
      /^(012|123|234|345|456|567|678|789|890|abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz)/i, // Sequential
      /^(qwerty|asdfgh|zxcvbn|password|admin|login)/i, // Keyboard patterns and common words
      /^(.{1,2})\1{3,}$/, // Short repeated patterns
    ];

    return commonPatterns.some(pattern => pattern.test(password));
  }

  /**
   * Format crack time for display
   */
  private formatCrackTime(crackTime: string): string {
    // Clean up the crack time display
    return crackTime.replace(/less than a second/, 'instantly')
      .replace(/(\d+) second/, '$1 sec')
      .replace(/(\d+) minute/, '$1 min')
      .replace(/(\d+) hour/, '$1 hr')
      .replace(/(\d+) day/, '$1 day')
      .replace(/(\d+) month/, '$1 mo')
      .replace(/(\d+) year/, '$1 yr')
      .replace(/centuries/, '100+ years');
  }

  /**
   * Hash multiple passwords in batch (useful for migrations)
   */
  public async hashPasswordsBatch(passwords: string[]): Promise<string[]> {
    const hashes: string[] = [];

    for (const password of passwords) {
      try {
        const hash = await this.hashPassword(password);
        hashes.push(hash);
      } catch (error) {
        logger.error('Failed to hash password in batch', {
          error: error instanceof Error ? error.message : error,
        });
        throw error;
      }
    }

    return hashes;
  }

  /**
   * Verify password meets minimum security requirements
   */
  public meetsMinimumRequirements(password: string): boolean {
    const validation = this.validatePassword(password);
    return validation.isValid && validation.strength!.score >= 2;
  }

  /**
   * Get password requirements as text
   */
  public getPasswordRequirements(): string[] {
    const requirements: string[] = [];

    requirements.push(`Must be between ${this.minLength} and ${this.maxLength} characters long`);

    if (this.requireUppercase) {
      requirements.push('Must contain at least one uppercase letter (A-Z)');
    }

    if (this.requireLowercase) {
      requirements.push('Must contain at least one lowercase letter (a-z)');
    }

    if (this.requireNumbers) {
      requirements.push('Must contain at least one number (0-9)');
    }

    if (this.requireSpecialChars) {
      requirements.push('Must contain at least one special character (@$!%*?&)');
    }

    requirements.push('Should not contain personal information');
    requirements.push('Should not be a commonly used password');

    return requirements;
  }

  /**
   * Estimate password entropy
   */
  public calculatePasswordEntropy(password: string): number {
    let charset = 0;

    if (/[a-z]/.test(password)) charset += 26;
    if (/[A-Z]/.test(password)) charset += 26;
    if (/[0-9]/.test(password)) charset += 10;
    if (/[^a-zA-Z0-9]/.test(password)) charset += 32; // Approximate special chars

    // Entropy = length * log2(charset)
    return password.length * Math.log2(charset);
  }
}

// Export singleton instance
export const passwordService = new PasswordService();
export default passwordService;
