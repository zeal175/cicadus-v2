# 🚀 Production Deployment Checklist

## Environment Variables Setup

### Required for Production

Set these in your Vercel dashboard under **Project Settings → Environment Variables**:

```bash
# CRITICAL: Your production domain
NEXT_PUBLIC_SITE_URL=https://cicadus.vercel.app

# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# AI API Keys
GEMINI_API_KEY=your_gemini_api_key
```

### Optional Variables

```bash
# OpenAI (if using additional AI features)
OPENAI_API_KEY=your_openai_api_key

# Vercel automatically provides this - don't set manually
# VERCEL_URL=auto-provided-by-vercel
```

## Supabase Configuration

### 1. Update Authentication Settings

In your Supabase dashboard:

1. Go to **Authentication → URL Configuration**
2. Set **Site URL**: `https://cicadus.vercel.app`
3. Add **Redirect URLs**:
   ```
   https://cicadus.vercel.app/auth/callback
   https://cicadus.vercel.app
   ```

### 2. OAuth Provider Setup (Google)

1. Go to **Authentication → Providers**
2. Enable **Google** provider
3. Add your Google OAuth credentials
4. Ensure redirect URIs in Google Console include:
   ```
   https://your-supabase-project.supabase.co/auth/v1/callback
   ```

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
- ⚠️ `Configuration issues: [list of errors]`

## Troubleshooting

### Common Issues

1. **OAuth redirects to localhost**
   - Verify `NEXT_PUBLIC_SITE_URL` is set correctly in Vercel
   - Check Supabase redirect URLs include your domain

2. **API calls failing**
   - Ensure all environment variables are set in Vercel
   - Check function logs in Vercel dashboard

3. **"Configuration issues" in console**
   - Missing required environment variables
   - Check the error list for specific missing variables

### Debug Steps

1. **Check Vercel Environment Variables**
   ```
   Project Settings → Environment Variables
   ```

2. **Check Vercel Function Logs**
   ```
   Project Dashboard → Functions → View Logs
   ```

3. **Test API Endpoints**
   ```
   https://cicadus.vercel.app/api/query-classifier
   ```

## Security Notes

- ✅ All hardcoded localhost references removed
- ✅ Environment-specific URL detection implemented
- ✅ Proper fallback hierarchy for URL resolution
- ✅ No sensitive data in client-side code

## Support

If you encounter issues:

1. Check Vercel deployment logs
2. Verify all environment variables are set
3. Test API endpoints individually
4. Check Supabase authentication settings

---

**Last Updated**: When deploying to production
**Verified Working**: https://cicadus.vercel.app 