import React, { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useProfileCompletion } from '@/hooks/useProfileCompletion';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { useNavigate } from 'react-router-dom';
import { CheckCircle, BookOpen, Award, Lock } from 'lucide-react';
import { RVT_TRAINING_MODULE_COUNT } from '@/constants/tracks';
import { Seo } from '@/components/Seo';

const Welcome = () => {
  const { user } = useAuth();
  const { completionPercentage, isProfileComplete } = useProfileCompletion();
  const { isStudent, isDispensaryManager, isTrainingCoordinator, isAdmin, isLoading: rolesLoading } = useUserRole();
  const navigate = useNavigate();

  // Role-based redirect: employees go to student dashboard
  useEffect(() => {
    if (rolesLoading) return;
    
    // Admin outranks every other role.
    if (isAdmin) {
      navigate('/admin', { replace: true });
      return;
    }

    // If employee/student only (not a manager/admin), redirect to student dashboard
    if (isStudent && !isDispensaryManager && !isTrainingCoordinator) {
      navigate('/student-dashboard', { replace: true });
    }
  }, [rolesLoading, isStudent, isDispensaryManager, isTrainingCoordinator, isAdmin, navigate]);

  useEffect(() => {
    const sendWelcomeEmail = async () => {
      if (!user) return;

      try {
        const userMetadata = user.user_metadata || {};
        const firstName = userMetadata.first_name || '';
        const lastName = userMetadata.last_name || '';

        await supabase.functions.invoke('send-welcome-email', {
          body: {
            email: user.email,
            firstName,
            lastName,
          },
        });

        console.log('Welcome email sent successfully');
      } catch (error) {
        console.error('Error sending welcome email:', error);
      }
    };

    sendWelcomeEmail();
  }, [user]);

  // Show loading while checking roles
  if (rolesLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50 flex items-center justify-center">
        <div className="text-center space-y-4">
          <Skeleton className="h-12 w-12 rounded-full mx-auto" />
          <Skeleton className="h-4 w-32 mx-auto" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-50">
      <Seo
        title="Welcome and Onboarding Checklist | ProCann Edu"
        description="New to ProCann Edu? Follow the onboarding checklist to complete your profile and start Maryland cannabis workforce education."
        path="/welcome"
      />
      <div className="container mx-auto px-4 py-12">
        <div className="max-w-4xl mx-auto">
          <Card className="mb-8">
            <CardHeader className="text-center bg-green-600 text-white">
              <CardTitle className="text-3xl mb-2">
                🎉 Welcome to ProCann Edu!
              </CardTitle>
              <p className="text-green-100">
                Your journey to cannabis certification starts here
              </p>
            </CardHeader>
            <CardContent className="p-8">
              <div className="text-center mb-8">
                <h2 className="text-2xl font-semibold text-gray-800 mb-4">
                  Hello {user?.user_metadata?.first_name}!
                </h2>
                <p className="text-gray-600 text-lg mb-4">
                  Thank you for joining Maryland's leading cannabis training platform. 
                  You're now ready to begin your certification journey.
                </p>
                <p className="text-sm text-gray-500">
                  Independent Maryland cannabis workforce education. Not MCA-endorsed; does not satisfy the annual agent training duty.
                </p>
              </div>

              {/* Interactive Onboarding Checklist */}
              <Card className="bg-gradient-to-r from-green-50 to-blue-50 mb-8">
                <CardContent className="p-6">
                  <h3 className="font-semibold text-lg mb-4">Your Onboarding Checklist</h3>
                  <div className="space-y-4">
                    {/* Step 1: Account Created */}
                    <div className="flex items-start gap-3">
                      <CheckCircle className="h-6 w-6 text-green-600 mt-1 flex-shrink-0" />
                      <div className="flex-1">
                        <p className="font-medium text-lg">Account Created ✅</p>
                        <p className="text-sm text-muted-foreground">Welcome to ProCann Edu!</p>
                      </div>
                    </div>
                    
                    {/* Step 2: Complete Profile */}
                    <div className="flex items-start gap-3">
                      {isProfileComplete() ? (
                        <CheckCircle className="h-6 w-6 text-green-600 mt-1 flex-shrink-0" />
                      ) : (
                        <div className="bg-orange-200 rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold mt-1 flex-shrink-0">
                          {completionPercentage}%
                        </div>
                      )}
                      <div className="flex-1">
                        <p className="font-medium text-lg">
                          Complete Profile {isProfileComplete() ? '✅' : '⏳'}
                        </p>
                        <Progress value={completionPercentage} className="mt-2 h-2" />
                        <p className="text-sm text-muted-foreground mt-2">
                          {isProfileComplete() 
                            ? "Your profile is complete!" 
                            : `${100 - completionPercentage}% remaining`}
                        </p>
                        {!isProfileComplete() && (
                          <Button 
                            size="sm" 
                            className="mt-3 bg-orange-600 hover:bg-orange-700" 
                            onClick={() => navigate('/profile')}
                          >
                            Complete Now ({100 - completionPercentage}% remaining)
                          </Button>
                        )}
                      </div>
                    </div>
                    
                    {/* Step 3: Start Training */}
                    <div className="flex items-start gap-3">
                      {isProfileComplete() ? (
                        <div className="bg-blue-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-sm font-bold mt-1 flex-shrink-0">
                          3
                        </div>
                      ) : (
                        <Lock className="h-6 w-6 text-gray-400 mt-1 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <p className="font-medium text-lg">Start Training 🚀</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {isProfileComplete() 
                            ? "Ready to begin! Click below to start Module 1." 
                            : "Complete your profile first to unlock training."}
                        </p>
                        {isProfileComplete() && (
                          <Button 
                            size="sm" 
                            className="mt-3 bg-blue-600 hover:bg-blue-700" 
                            onClick={() => navigate('/course')}
                          >
                            Start Module 1
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                <div className="text-center">
                  <CheckCircle className="h-12 w-12 text-green-600 mx-auto mb-4" />
                  <h3 className="font-semibold mb-2">Account Created</h3>
                  <p className="text-sm text-gray-600">Your account is set up and ready</p>
                </div>
                <div className="text-center">
                  <BookOpen className="h-12 w-12 text-blue-600 mx-auto mb-4" />
                  <h3 className="font-semibold mb-2">Course Access</h3>
                  <p className="text-sm text-gray-600">{RVT_TRAINING_MODULE_COUNT} modules now available</p>
                </div>
                <div className="text-center">
                  <Award className="h-12 w-12 text-yellow-600 mx-auto mb-4" />
                  <h3 className="font-semibold mb-2">Certification Ready</h3>
                  <p className="text-sm text-gray-600">Earn your certificate of completion</p>
                </div>
              </div>

              <div className="text-center">
                <Button 
                  onClick={() => navigate('/dashboard')}
                  size="lg"
                  className="bg-green-600 hover:bg-green-700 me-4"
                >
                  Go to Dashboard
                </Button>
                {isProfileComplete() && (
                  <Button 
                    onClick={() => navigate('/course')}
                    size="lg"
                    variant="outline"
                  >
                    Start Course
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <h3 className="font-semibold text-lg mb-4">Course Overview: Maryland Cannabis Compliance</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-medium text-green-700 mb-3">Course Structure</h4>
                  <ul className="space-y-2 text-sm text-gray-600">
                    <li>• {RVT_TRAINING_MODULE_COUNT} comprehensive modules</li>
                    <li>• Self-paced learning</li>
                    <li>• Interactive quizzes</li>
                    <li>• Final certification exam</li>
                    <li>• Immediate certificate upon passing</li>
                  </ul>
                </div>
                <div>
                  <h4 className="font-medium text-green-700 mb-3">Key Topics Covered</h4>
                  <ul className="space-y-2 text-sm text-gray-600">
                    <li>• Maryland cannabis regulations</li>
                    <li>• Patient safety and compliance</li>
                    <li>• Inventory management</li>
                    <li>• Security requirements</li>
                    <li>• Quality control standards</li>
                  </ul>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default Welcome;