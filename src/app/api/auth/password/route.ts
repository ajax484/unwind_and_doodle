import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabaseClient, createEphemeralAuthClient } from '@/lib/supabase/client';
import { linkOrCreateCustomerAccount } from '@/services/customer-account.service';
import { setAuthCookies } from '@/lib/auth-helpers';
import { z } from 'zod';

const PasswordSignInSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  intent: z.enum(['admin', 'customer', 'auto']).optional().default('auto'),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = PasswordSignInSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || 'Invalid credentials format' },
        { status: 400 }
      );
    }

    const { email, password, intent } = parsed.data;
    const cleanEmail = email.trim().toLowerCase();
    const supabase = getServiceSupabaseClient();
    const authClient = createEphemeralAuthClient(supabase);

    // Authenticate with Supabase Auth (using ephemeral client to keep service client pure)
    const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (authError || !authData.user || !authData.session) {
      return NextResponse.json(
        { success: false, error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    const user = authData.user;

    // Check organization membership (with fallback if PostgREST schema cache is still reloading new columns)
    let member: any = null;
    const { data: members, error: memberError } = await supabase
      .from('organization_members')
      .select('id, organization_id, user_id, role, is_active')
      .eq('user_id', user.id)
      .limit(1);

    if (memberError) {
      console.warn('[auth.password] Extended membership query failed, falling back to core columns:', memberError.message);
      const { data: fallbackMembers } = await supabase
        .from('organization_members')
        .select('id, organization_id, user_id, role')
        .eq('user_id', user.id)
        .limit(1);
      member = fallbackMembers && fallbackMembers.length > 0 ? fallbackMembers[0] : null;
    } else {
      member = members && members.length > 0 ? members[0] : null;
    }

    const isOrgMember = Boolean(member);
    const isDisabledMember = Boolean(member && member.is_active === false);

    // 3. Handle Admin Explicit Intent
    if (intent === 'admin') {
      if (!isOrgMember) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Access Denied: Your account is authenticated, but you are not registered as an administrator or team member in this organization.',
            code: 'FORBIDDEN',
          },
          { status: 403 }
        );
      }

      if (isDisabledMember) {
        return NextResponse.json(
          {
            success: false,
            error: 'This staff account has been disabled. Please contact the store owner.',
            code: 'FORBIDDEN',
          },
          { status: 403 }
        );
      }

      const response = NextResponse.json({
        success: true,
        data: {
          userType: 'merchant',
          redirectTo: '/admin',
          user: {
            id: user.id,
            email: user.email,
          },
          membership: {
            id: member?.id,
            organizationId: member?.organization_id,
            role: member?.role,
          },
        },
      });

      // Set secure HTTP-only session cookies
      setAuthCookies(response, {
        accessToken: authData.session.access_token,
        refreshToken: authData.session.refresh_token,
      });

      return response;
    }

    // 4. Handle Customer or Auto Intent
    if (isOrgMember && !isDisabledMember && intent === 'auto') {
      // User is an existing admin/merchant logging in via generic flow
      const response = NextResponse.json({
        success: true,
        data: {
          userType: 'merchant',
          redirectTo: '/admin',
          user: {
            id: user.id,
            email: user.email,
          },
          membership: {
            id: member?.id,
            organizationId: member?.organization_id,
            role: member?.role,
          },
        },
      });

      setAuthCookies(response, {
        accessToken: authData.session.access_token,
        refreshToken: authData.session.refresh_token,
      });

      return response;
    }

    // User is a storefront customer -> Link or create customer record
    const customer = await linkOrCreateCustomerAccount(supabase, {
      id: user.id,
      email: user.email || cleanEmail,
      user_metadata: user.user_metadata,
    });

    const response = NextResponse.json({
      success: true,
      data: {
        userType: 'customer',
        redirectTo: '/account',
        customer,
        user: {
          id: user.id,
          email: user.email,
        },
      },
    });

    // Set secure HTTP-only session cookies
    setAuthCookies(response, {
      accessToken: authData.session.access_token,
      refreshToken: authData.session.refresh_token,
    });

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Authentication failed';
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
