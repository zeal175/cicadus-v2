#!/usr/bin/env node

/**
 * Clear Auth State Utility
 * 
 * This script helps clear invalid authentication state that might cause
 * infinite loops with Supabase auth refresh tokens.
 */

console.log('🧹 Auth State Cleanup Utility');
console.log('=============================\n');

console.log('To clear invalid auth state in your browser:');
console.log('');
console.log('1. Open your browser DevTools (F12)');
console.log('2. Go to Console tab');
console.log('3. Paste and run this command:');
console.log('');
console.log('   localStorage.clear();');
console.log('   sessionStorage.clear();');
console.log('   document.cookie.split(";").forEach(c => {');
console.log('     document.cookie = c.replace(/^ +/, "").replace(/=.*/, "=;expires=" + new Date().toUTCString() + ";path=/");');
console.log('   });');
console.log('   location.reload();');
console.log('');
console.log('4. Alternatively, in DevTools Application tab:');
console.log('   - Clear Local Storage');
console.log('   - Clear Session Storage');
console.log('   - Clear Cookies for localhost:3000');
console.log('');
console.log('5. Restart your dev server after clearing:');
console.log('   npm run dev');
console.log('');
console.log('This will remove invalid refresh tokens causing the error loop.'); 