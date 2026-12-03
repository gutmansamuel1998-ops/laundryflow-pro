import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';
import { currentRuntime } from '@/lib/runtimeConfig';
import { completeNativeLogin, closeNativeBrowser, listenForAuthReturn, signOutNative, buildLogoutUrl, safeErrorInfo } from '@/lib/nativeAuth';
import { nativeScheduler } from '@/lib/nativeNotifications';

// Web: unchanged. Native app: absolute addresses and browser-based sign-in (see src/lib/nativeAuth.js).
const runtime = currentRuntime(appParams.appBaseUrl);

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  useEffect(() => {
    checkAppState();
  }, []);

  // Native app only: the phone's browser hands the token back through a link that reopens the app.
  useEffect(() => {
    if (!runtime.native) return undefined;
    let stop = () => {};
    let cancelled = false;
    listenForAuthReturn({
      onUrl: (url) => {
        // The link carries only a one-time code; the token comes back from the hand-off once this
        // device proves it holds the verifier it never shared.
        completeNativeLogin(url, {
          setToken: (token) => {
            base44.auth.setToken(token);
            appParams.token = token;
          },
          redeem: ({ code, state, verifier }) =>
            base44.functions
              .invoke("nativeAuthHandoff", { action: "redeem", code, state, verifier })
              .then((response) => response && response.data),
        })
          .then((result) => {
            if (result.ok) {
              closeNativeBrowser();
              checkAppState();
            }
          })
          .catch(() => {});
      },
    })
      .then((off) => {
        if (cancelled) off();
        else stop = off;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: runtime.publicApiBase,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });
      
      try {
        const publicSettings = await appClient.get(`/prod/public-settings/by-id/${appParams.appId}`);
        setAppPublicSettings(publicSettings);
        
        // If we got the app public settings successfully, check if user is authenticated
        if (appParams.token) {
          await checkUserAuth();
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        // Log only status and a trimmed message: the full error object can carry the request, including the token.
        console.error('App state check failed:', safeErrorInfo(appError));
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', safeErrorInfo(error));
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async () => {
    try {
      // Now check if the user is authenticated
      setIsLoadingAuth(true);
      const currentUser = await base44.auth.me();
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
    } catch (error) {
      console.error('User auth check failed:', safeErrorInfo(error));
      setIsLoadingAuth(false);
      setIsAuthenticated(false);
      
      // If user auth fails, it might be an expired token
      if (error.status === 401 || error.status === 403) {
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      }
    }
  };

  const logout = (shouldRedirect = true) => {
    setUser(null);
    setIsAuthenticated(false);

    if (runtime.native) {
      // Cancel this person's scheduled reminders first so the next person on this phone never gets them.
      signOutNative({
        cancelNotifications: () => nativeScheduler.cancelAll(),
        // Also end the sign-in the phone's browser keeps, so the next "Sign in" asks who is signing in.
        openLogout: () => {
          const Browser = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
          return Browser && typeof Browser.open === 'function'
            ? Browser.open({ url: buildLogoutUrl({ appBaseUrl: appParams.appBaseUrl }) })
            : undefined;
        },
      });
      return;
    }

    if (shouldRedirect) {
      // Use the SDK's logout method which handles token cleanup and redirect
      base44.auth.logout(window.location.href);
    } else {
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Native app: the sign-in screen starts browser sign-in when the person taps the button.
    if (runtime.native) return;
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      isNative: runtime.native,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};