import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Brain, Shield, Zap, TrendingUp, MapPin, DollarSign, Check, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BUSINESS_RULES } from "@/config/business-rules";
import { Seo } from "@/components/Seo";

export default function CompetitorComparison() {
  const navigate = useNavigate();
  const checkoutEnabled = BUSINESS_RULES.PUBLIC_SELF_SERVE_CHECKOUT_ENABLED;

  const features = [
    { feature: "Maryland-Specific Content", proCannEdu: "Tailored to MD", industryStandard: "Multi-state generic" },
    { feature: "AI-Powered ROI Tracking", proCannEdu: "Real-time", industryStandard: "Manual reporting" },
    { feature: "Maryland rule monitoring", proCannEdu: "We review published rules", industryStandard: "Quarterly updates" },
    { feature: "AI Compliance Assistant", proCannEdu: "24/7 access", industryStandard: "Email support" },
    { feature: "Analytics Dashboard", proCannEdu: "Real-time", industryStandard: "Basic reporting" },
    { feature: "Compliance Risk Scoring", proCannEdu: "Predictive AI", industryStandard: "Not available" },
    { feature: "Mobile Learning", proCannEdu: "Fully optimized", industryStandard: "Limited" },
    { feature: "Certificate Verification", proCannEdu: "Secure QR system", industryStandard: "PDF format" },
    { feature: "Exam Preparation", proCannEdu: "AI-powered study tools", industryStandard: "Self-study materials" },
    { feature: "Average Completion Time", proCannEdu: "Self-paced", industryStandard: "Varies" },
  ];

  const renderCell = (value: boolean | string) => {
    if (typeof value === 'boolean') {
      return value ? (
        <Check className="h-5 w-5 text-green-600 mx-auto" />
      ) : (
        <X className="h-5 w-5 text-red-400 mx-auto" />
      );
    }
    return <span className="text-sm font-medium">{value}</span>;
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-accent/10 py-16 px-4">
      <Seo
        title="Maryland Training Feature Comparison | ProCann Edu"
        description="Compare ProCann Edu’s Maryland-specific cannabis training features with typical industry options. We are not on the MCA approved RVT list."
        path="/why-procann"
      />
      <div className="container mx-auto max-w-6xl">
        {/* Hero Section */}
        <div className="text-center mb-12">
          <Badge variant="secondary" className="mb-4">
            Feature Overview
          </Badge>
          <h1 className="text-4xl md:text-5xl font-bold mb-4 bg-gradient-to-r from-primary to-green-600 bg-clip-text text-transparent">
            What Makes ProCann Edu Unique for Maryland
          </h1>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            Specialized features designed specifically for Maryland dispensaries and cannabis professionals
          </p>
        </div>

        {/* Comparison Table */}
        <Card className="mb-12 shadow-xl">
          <CardHeader>
            <CardTitle className="text-2xl md:text-3xl text-center">What Makes ProCann Edu Unique</CardTitle>
            <p className="text-center text-muted-foreground mt-2">
              Objective comparison of Maryland-specific features based on publicly available information
            </p>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="font-bold">Feature</TableHead>
                  <TableHead className="font-bold text-primary">ProCann Edu</TableHead>
                  <TableHead className="font-bold">Industry Standard</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {features.map((feature, index) => (
                  <TableRow key={index}>
                    <TableCell className="font-medium">{feature.feature}</TableCell>
                    <TableCell>{renderCell(feature.proCannEdu)}</TableCell>
                    <TableCell>{renderCell(feature.industryStandard)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-xs text-muted-foreground mt-4 text-center">
              Based on publicly available information and platform features
            </p>
          </CardContent>
        </Card>

        {/* Maryland-Specific Capabilities */}
        <div className="mb-16">
          <h2 className="text-3xl font-bold text-center text-foreground mb-8">
            Maryland-Specific Capabilities
          </h2>
          <div className="grid md:grid-cols-3 gap-6">
            <Card className="text-center p-6 hover:shadow-lg transition-shadow border-primary/20">
              <Shield className="h-16 w-16 text-primary mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2 text-primary">Maryland Rule Monitoring</h3>
              <p className="text-muted-foreground">
                We monitor published Maryland cannabis rules. We are not on the MCA approved RVT list.
              </p>
            </Card>

            <Card className="text-center p-6 hover:shadow-lg transition-shadow border-primary/20">
              <Brain className="h-16 w-16 text-primary mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2 text-primary">Real-Time ROI Analytics</h3>
              <p className="text-muted-foreground">
                AI-powered tracking of compliance savings through reduced retakes, faster training completion, 
                and efficiency improvements—with transparent methodology available for review.
              </p>
            </Card>

            <Card className="text-center p-6 hover:shadow-lg transition-shadow border-primary/20">
              <MapPin className="h-16 w-16 text-primary mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2 text-primary">Maryland-First Design</h3>
              <p className="text-muted-foreground">
                Content developed exclusively for Maryland's regulatory environment. Every scenario and 
                example reflects actual Maryland dispensary operations and compliance requirements.
              </p>
            </Card>
          </div>
        </div>

        {/* Why Maryland-Specific Matters */}
        <Card className="mb-12 bg-gradient-to-br from-primary/5 to-accent/10 border-primary/20">
          <CardContent className="p-8">
            <div className="flex items-start gap-4">
              <Shield className="h-12 w-12 text-primary flex-shrink-0 mt-1" />
              <div>
                <h3 className="text-2xl font-bold mb-4 text-foreground">Why Maryland-Specific Training Matters</h3>
                <div className="space-y-3 text-muted-foreground">
                  <p className="flex items-start gap-2">
                    <Zap className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                    <span><strong>Maryland rule monitoring:</strong> We monitor published Maryland cannabis rules. We are not on the MCA approved RVT list.</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Zap className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                    <span><strong>Local compliance expertise:</strong> Content developed by Maryland cannabis professionals familiar with county-specific requirements and MCA audit patterns</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Zap className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                    <span><strong>{checkoutEnabled ? 'Pricing' : 'Workforce education'}:</strong> {checkoutEnabled
                      ? `$${BUSINESS_RULES.SEAT_PRICE_USD} per employee. Transparent pricing and no hidden fees`
                      : 'Contact us about seats for your organization.'}</span>
                  </p>
                  <p className="flex items-start gap-2">
                    <Zap className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                    <span><strong>Comprehensive preparation:</strong> AI-powered study tools and practice exams designed to support first-attempt success</span>
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* CTA Section */}
        <div className="text-center bg-gradient-to-r from-primary to-accent rounded-2xl p-8 text-white">
          <h3 className="text-3xl font-bold mb-4">
            Experience Maryland-Specific Cannabis Compliance Training
          </h3>
          <p className="text-xl mb-6 text-white/90">
            See how ProCann Edu's unique features support your compliance goals
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              size="lg"
              onClick={() => navigate('/org/apply')}
              className="bg-white text-primary hover:bg-white/90 shadow-lg"
            >
              <DollarSign className="h-5 w-5 me-2" />
              Request Information
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => navigate(checkoutEnabled ? '/roi-calculator-public' : '/get-started')}
              className="bg-white/10 border-2 border-white text-white hover:bg-white/20"
            >
              {checkoutEnabled ? 'Calculate Your ROI' : 'Explore workforce education'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
