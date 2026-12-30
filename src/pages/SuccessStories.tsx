import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle, Shield, Clock, MapPin, ArrowRight, BookOpen, Award } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BUSINESS_RULES } from '@/config/business-rules';
import { Seo } from '@/components/Seo';

const checkoutEnabled = BUSINESS_RULES.PUBLIC_SELF_SERVE_CHECKOUT_ENABLED;

const platformFeatures = [
  {
    icon: BookOpen,
    title: "24 Comprehensive Modules",
    description: "Maryland-focused curriculum covering Maryland cannabis workplace compliance topics"
  },
  {
    icon: Clock,
    title: "Self-Paced Learning",
    description: "Learn at your own pace, with 24/7 access"
  },
  {
    icon: Shield,
    title: "Maryland-focused content",
    description: "Does not satisfy the annual responsible vendor / agent training duty."
  },
  {
    icon: MapPin,
    title: "Serving All 24 Counties",
    description: "Training designed for Maryland dispensary employees statewide"
  },
  {
    icon: Award,
    title: "Verifiable Certificates",
    description: "Digital certificates with public verification portal for employers"
  },
];

export default function SuccessStories() {
  const navigate = useNavigate();

  const features = [
    ...platformFeatures,
    checkoutEnabled
      ? {
          icon: CheckCircle,
          title: "$49.99 per seat",
          description: "ProCann Edu charges $49.99 per student."
        }
      : {
          icon: CheckCircle,
          title: "Workforce education",
          description: "Contact us about seats for your team."
        }
  ];

  return (
    <div className="min-h-screen bg-background">
      <Seo
        title="Maryland Cannabis Workforce Training | ProCann Edu"
        description="Self-paced Maryland cannabis workforce education with publicly verifiable certificates. Does not satisfy the annual agent training duty."
        path="/success-stories"
      />
      {/* Hero Section */}
      <section className="relative py-20 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-background to-background" />
        <div className="container relative">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-4xl md:text-5xl font-bold mb-6">
              Maryland Cannabis Compliance Training Built for Success
            </h1>
            <p className="text-xl text-muted-foreground mb-8">
              ProCann Edu provides Maryland cannabis workforce education designed specifically for Maryland cannabis professionals
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Button size="lg" onClick={() => navigate(checkoutEnabled ? '/signup' : '/get-started')}>
                {checkoutEnabled ? 'Start training — $49.99' : 'Explore workforce education'}
                <ArrowRight className="ms-2 h-4 w-4 rtl-flip" />
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate('/faq')}>
                Learn More
              </Button>
            </div>
            <p className="text-xs text-muted-foreground mt-4 max-w-xl mx-auto">Optional continuing education. This course does not satisfy Maryland's annual responsible vendor / agent training duty.</p>
          </div>
        </div>
      </section>

      {/* Platform Features */}
      <section className="py-20">
        <div className="container">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold mb-4">What Sets ProCann Edu Apart</h2>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto">
              Designed by Maryland cannabis and education professionals for Maryland's unique regulatory environment
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, idx) => (
              <Card key={idx} className="hover:shadow-lg transition-shadow">
                <CardContent className="pt-6">
                  <div className="flex items-start gap-4">
                    <div className="p-3 rounded-lg bg-primary/10">
                      <feature.icon className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-lg mb-2">{feature.title}</h3>
                      <p className="text-muted-foreground text-sm">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Our Commitment Section */}
      <section className="py-20 bg-muted/30">
        <div className="container">
          <div className="max-w-3xl mx-auto text-center">
            <h2 className="text-3xl font-bold mb-6">Our Commitment to Maryland</h2>
            <p className="text-lg text-muted-foreground mb-8">
              ProCann Edu was built by Marylanders for Maryland. We understand the unique challenges and opportunities in our state's cannabis industry, and we're committed to training professionals who will uphold the highest standards of compliance and customer care.
            </p>
            <div className="grid md:grid-cols-3 gap-6 text-start">
              <div className="p-6 bg-background rounded-lg border">
                <h3 className="font-semibold mb-2">Local Expertise</h3>
                <p className="text-sm text-muted-foreground">
                  Curriculum developed by Maryland cannabis and education professionals
                </p>
              </div>
              <div className="p-6 bg-background rounded-lg border">
                <h3 className="font-semibold mb-2">Regulatory Focus</h3>
                <p className="text-sm text-muted-foreground">
                  Content written for Maryland cannabis workplaces
                </p>
              </div>
              <div className="p-6 bg-background rounded-lg border">
                <h3 className="font-semibold mb-2">
                  {checkoutEnabled ? 'Accessible Pricing' : 'Workforce education'}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {checkoutEnabled
                    ? '$49.99 per student.'
                    : 'Contact us about seats for your organization.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-gradient-to-br from-primary to-primary-glow text-primary-foreground">
        <div className="container text-center">
          <h2 className="text-3xl font-bold mb-4">
            {checkoutEnabled ? 'Ready to Start Training?' : 'Ready to explore workforce education?'}
          </h2>
          <p className="text-lg mb-8 opacity-90 max-w-2xl mx-auto">
            Join Maryland cannabis professionals who trust ProCann Edu for Maryland cannabis workforce education
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Button size="lg" variant="secondary" onClick={() => navigate(checkoutEnabled ? '/signup' : '/get-started')}>
              {checkoutEnabled ? 'Start training — $49.99' : 'Explore workforce education'}
              <ArrowRight className="ms-2 h-4 w-4 rtl-flip" />
            </Button>
            <Button size="lg" variant="outline" className="bg-transparent border-white text-white hover:bg-white/10" onClick={() => navigate('/why-procann')}>
              See Full Details
            </Button>
          </div>
          <p className="text-xs mt-4 opacity-90 max-w-xl mx-auto">Optional continuing education. This course does not satisfy Maryland's annual responsible vendor / agent training duty.</p>
        </div>
      </section>
    </div>
  );
}
