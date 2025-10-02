import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { orcidSyncService } from '../../../lib/orcidSyncService.js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const body = await request.json();
    const { orcid, labId } = body;

    if (!orcid || !labId) {
      return NextResponse.json({ error: 'ORCID and Lab ID required' }, { status: 400 });
    }

    // Validate ORCID format (basic check)
    const orcidRegex = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
    if (!orcidRegex.test(orcid)) {
      return NextResponse.json({ error: 'Invalid ORCID format' }, { status: 400 });
    }

    // Get user profile to verify PI role and domain verification
    const { data: profile, error: profileError } = await supabase
      .from('profiles_ext')
      .select('role, is_domain_verified')
      .eq('user_id', (await request.headers.get('x-user-id')) || '')
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
    }

    if (profile.role !== 'pi') {
      return NextResponse.json({ error: 'Only PIs can sync publications' }, { status: 403 });
    }

    if (!profile.is_domain_verified) {
      return NextResponse.json({ error: 'Domain verification required' }, { status: 403 });
    }

    // Verify lab ownership
    const { data: lab, error: labError } = await supabase
      .from('labs')
      .select('id, owner_user_id')
      .eq('id', labId)
      .single();

    if (labError || !lab) {
      return NextResponse.json({ error: 'Lab not found' }, { status: 404 });
    }

    if (lab.owner_user_id !== (await request.headers.get('x-user-id'))) {
      return NextResponse.json({ error: 'Not authorized to sync this lab' }, { status: 403 });
    }

    // Sync publications
    const result = await orcidSyncService.syncPublications(orcid, labId);

    return NextResponse.json({
      success: true,
      result
    });

  } catch (error) {
    console.error('Error syncing ORCID publications:', error);
    return NextResponse.json({ 
      error: 'Failed to sync publications',
      details: error.message 
    }, { status: 500 });
  }
}

