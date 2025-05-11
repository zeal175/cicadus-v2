import React from 'react'

export function CircularProgress({ size = 'default', className = '' }) {
  const sizeClasses = {
    'default': 'h-8 w-8',
    'sm': 'h-5 w-5',
    'lg': 'h-10 w-10'
  }
  
  const sizeClass = sizeClasses[size] || sizeClasses.default
  
  return (
    <div className={`inline-block animate-spin rounded-full border-4 border-solid border-lime-500 border-t-transparent ${sizeClass} ${className}`} role="status" aria-label="loading">
      <span className="sr-only">Loading...</span>
    </div>
  )
}
