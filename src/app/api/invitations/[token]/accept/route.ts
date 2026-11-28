import { NextRequest, NextResponse } from 'next/server';
import { extractAuthToken, setAuthCookies } from '@/lib/auth-helpers';
import { getServiceSupabaseClient, createEphemeralAuthClient } from '@/lib/supabase/client';
import { acceptTeamInvitation } from '@/services/team.service';
import { AcceptInvitationBodySchema } from '@/types/admin-team';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Missing invitation token' },
        { status: 400 }
      );
    }

    const supabase = getServiceSupabaseClient();

    // 1. Fetch invitation record to know the invited email and validate status
    const { data: invitation, error: invError } = await supabase
      .from('organization_invitations')
      .select('id, organization_id, email, role, expires_at, accepted_at')
      .eq('token', token.trim())
      .maybeSingle();

    if (invError || !invitation) {
      return NextResponse.json(
        { success: false, error: 'Invalid invitation: The link is invalid or does not exist' },
        { status: 400 }
      );
    }

    if (invitation.accepted_at) {
      return NextResponse.json(
        { success: false, error: 'This invitation has already been accepted and cannot be reused' },
        { status: 400 }
      );
    }

    if (new Date(invitation.expires_at).getTime() < Date.now()) {
      return NextResponse.json(
        { success: false, error: 'This invitation has expired. Please request a new invitation.' },
        { status: 400 }
      );
    }

    // 2. Check if a password was provided in the request body for direct account creation / sign-in
    let parsedBody: { password?: string; fullName?: string; mode?: 'signup' | 'signin' | 'auto' } = {};
    try {
      const rawJson = await req.json();
      const parseResult = AcceptInvitationBodySchema.safeParse(rawJson);
      if (!parseResult.success) {
        return NextResponse.json(
          {
            success: false,
            error: 'Validation failed',
            details: parseResult.error.flatten().fieldErrors,
          },
          { status: 400 }
        );
      }
      parsedBody = parseResult.data;
    } catch {
      // Empty body is permissible if authenticating via cookie or header
    }

    const password = parsedBody.password?.trim();
    const fullName = parsedBody.fullName?.trim() || 'Team Member';
    const mode = parsedBody.mode || 'auto';

    let currentUser: { id: string; email?: string; user_metadata?: Record<string, any> } | null = null;
    let sessionToken: string | null = null;
    let refreshToken: string | null = null;

    if (password) {
      const authClient = createEphemeralAuthClient(supabase);

      if (mode === 'signin') {
        const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
          email: invitation.email,
          password,
        });

        if (signInError || !signInData?.user || !signInData?.session) {
          return NextResponse.json(
            {
              success: false,
              error: 'Invalid email or password. Please check your password and try again.',
            },
            { status: 401 }
          );
        }

        currentUser = {
          id: signInData.user.id,
          email: signInData.user.email,
          user_metadata: signInData.user.user_metadata,
        };
        sessionToken = signInData.session.access_token;
        refreshToken = signInData.session.refresh_token || null;
      } else {
        // Try signing in first in case the user already has an account with this password
        const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
          email: invitation.email,
          password,
        });

        if (!signInError && signInData?.user && signInData?.session) {
          currentUser = {
            id: signInData.user.id,
            email: signInData.user.email,
            user_metadata: signInData.user.user_metadata,
          };
          sessionToken = signInData.session.access_token;
          refreshToken = signInData.session.refresh_token || null;
        } else {
          // Create user directly via admin API (auto-confirmed)
          let createdUserId: string | null = null;
          let accountAlreadyExists = false;

          if (supabase.auth.admin && typeof supabase.auth.admin.createUser === 'function') {
            const { data: createData, error: createError } = await supabase.auth.admin.createUser({
              email: invitation.email,
              password,
              email_confirm: true,
              user_metadata: { full_name: fullName },
            });

            if (!createError && createData?.user) {
              createdUserId = createData.user.id;
            } else if (createError) {
              const errMsg = createError.message?.toLowerCase() || '';
              if (
                errMsg.includes('already been registered') ||
                errMsg.includes('already registered') ||
                errMsg.includes('already exists') ||
                errMsg.includes('email_exists')
              ) {
                accountAlreadyExists = true;
              } else {
                return NextResponse.json(
                  { success: false, error: createError.message || 'Failed to create user account' },
                  { status: 400 }
                );
              }
            }
          }

          if (accountAlreadyExists) {
            return NextResponse.json(
              {
                success: false,
                error:
                  'An account with this email already exists. Please switch to "Sign In" and enter your existing password.',
                code: 'ACCOUNT_EXISTS',
              },
              { status: 409 }
            );
          }

          // Fallback to standard signUp if admin API is not available in mock/test
          if (!createdUserId) {
            const { data: signUpData, error: signUpError } = await authClient.auth.signUp({
              email: invitation.email,
              password,
              options: {
                data: { full_name: fullName },
              },
            });

            if (signUpError) {
              const errMsg = signUpError.message?.toLowerCase() || '';
              if (errMsg.includes('already registered') || errMsg.includes('already exists')) {
                return NextResponse.json(
                  {
                    success: false,
                    error:
                      'An account with this email already exists. Please switch to "Sign In" and enter your existing password.',
                    code: 'ACCOUNT_EXISTS',
                  },
                  { status: 409 }
                );
              }
              return NextResponse.json(
                { success: false, error: signUpError.message || 'Failed to create user account' },
                { status: 400 }
              );
            }

            if (signUpData?.user) {
              createdUserId = signUpData.user.id;
            }
            if (signUpData?.session) {
              sessionToken = signUpData.session.access_token;
              refreshToken = signUpData.session.refresh_token;
            }
          }

          // Now sign in to get active session (if signUp didn't already provide one)
          if (!sessionToken || !createdUserId) {
            const { data: authData, error: authError } = await authClient.auth.signInWithPassword({
              email: invitation.email,
              password,
            });

            if (authError || !authData?.user || !authData?.session) {
              return NextResponse.json(
                { success: false, error: authError?.message || 'Authentication failed' },
                { status: 401 }
              );
            }

            currentUser = {
              id: authData.user.id,
              email: authData.user.email,
              user_metadata: authData.user.user_metadata,
            };
            sessionToken = authData.session.access_token;
            refreshToken = authData.session.refresh_token;
          } else {
            currentUser = {
              id: createdUserId,
              email: invitation.email,
              user_metadata: { full_name: fullName },
            };
          }
        }
      }
    } else {
      // 3. Authenticate via existing session token or test headers
      const authToken = extractAuthToken(req);
      const testUserId = req.headers.get('x-test-user-id') || req.headers.get('x-user-id');
      const testEmail = req.headers.get('x-test-email') || req.headers.get('x-user-email');

      if (testUserId && testEmail && process.env.NODE_ENV === 'test') {
        currentUser = {
          id: testUserId,
          email: testEmail,
        };
      } else if (authToken) {
        const { data: userData, error: userError } = await supabase.auth.getUser(authToken);
        if (!userError && userData?.user) {
          currentUser = {
            id: userData.user.id,
            email: userData.user.email,
            user_metadata: userData.user.user_metadata,
          };
          sessionToken = authToken;
        }
      }
    }

    if (!currentUser) {
      return NextResponse.json(
        {
          success: false,
          error: 'Authentication required: Please enter a password or sign in to accept this invitation',
          code: 'UNAUTHENTICATED',
        },
        { status: 401 }
      );
    }

    // 4. Accept the invitation & assign organization role
    const result = await acceptTeamInvitation(supabase, currentUser, token);

    const response = NextResponse.json({
      success: true,
      data: result,
      message: 'Invitation successfully accepted! Welcome to the team.',
    });

    // 5. If we obtained a session token, set the session cookies
    if (sessionToken) {
      setAuthCookies(response, {
        accessToken: sessionToken,
        refreshToken,
      });
    }

    return response;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to accept invitation';
    const isMismatch = msg.includes('Email mismatch');
    const isInvalid =
      msg.includes('Invalid invitation') ||
      msg.includes('expired') ||
      msg.includes('already been accepted');

    return NextResponse.json(
      {
        success: false,
        error: msg,
      },
      {
        status: isMismatch ? 403 : isInvalid ? 400 : 500,
      }
    );
  }
}
