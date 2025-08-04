# 🚀 Production Deployment Checklist

## Environment Variables Setup

### Required for Production

Set these in your Vercel dashboard under **Project Settings → Environment Variables**:

```bash
# CRITICAL: Your production domain
NEXT_PUBLIC_SITE_URL=https://app.cicadus.com

# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# AI API Keys
GEMINI_API_KEY=your_gemini_api_key
```

### Development Environment

For local development, the app will automatically use:
- `http://localhost:3000` for development
- `https://app.cicadus.com` for production

**No additional configuration needed** - the app detects the environment automatically.

## Supabase Configuration

### 1. Update Authentication Settings

In your Supabase dashboard:

1. Go to **Authentication → URL Configuration**
2. Set **Site URL**: `https://app.cicadus.com`
3. Add **Redirect URLs**:
   ```
   https://app.cicadus.com/auth/callback
   https://app.cicadus.com
   http://localhost:3000/auth/callback  (for development)
   http://localhost:3000  (for development)
   ```

### 2. OAuth Provider Setup (Google)

1. Go to **Authentication → Providers**
2. Enable **Google** provider
3. Add your Google OAuth credentials
4. Ensure redirect URIs in Google Console include:
   ```
   https://your-supabase-project.supabase.co/auth/v1/callback
   ```

## Environment-Aware Configuration

The app now automatically handles different environments:

- **Development**: Uses `http://localhost:3000`
- **Production**: Uses `NEXT_PUBLIC_SITE_URL` or falls back to `https://app.cicadus.com`

This ensures OAuth flows work correctly in both environments without manual configuration.

## Deployment Steps

### 1. Pre-deployment Verification

```bash
# Test build locally
npm run build
npm run start

# Check for TypeScript/ESLint errors
npm run lint
```

### 2. Deploy to Vercel

#### Option A: Vercel CLI
```bash
vercel --prod
```

#### Option B: GitHub Integration
1. Push to main branch
2. Vercel auto-deploys

### 3. Post-deployment Verification

✅ **Check these after deployment:**

- [ ] App loads at your Vercel URL
- [ ] Google OAuth login works
- [ ] API routes respond correctly
- [ ] Citation graph functionality works
- [ ] No console errors related to environment variables

## Configuration Validation

The app includes automatic configuration validation. Check the browser console for:

- ✅ `Configuration validated successfully`
- ✅ `OAuth configuration looks good`

## Troubleshooting

### OAuth Issues
1. **Check Supabase redirect URLs** match your domain
2. **Verify Google OAuth settings** in Google Console
3. **Ensure environment variables** are set correctly in Vercel

### Session Issues
1. **Clear browser cookies** and try again
2. **Check Supabase project** is not paused
3. **Verify domain configuration** in Supabase dashboard

### Environment Issues
1. **Development**: Should use `http://localhost:3000`
2. **Production**: Should use `https://app.cicadus.com`
3. **Check Vercel environment variables** are set correctly 