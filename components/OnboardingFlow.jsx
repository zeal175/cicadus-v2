"use client";

import { useState, useEffect, useMemo } from "react";
import { X, Sparkles, Search, FileText, GitBranch, BookOpen, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CITATION_TREE_HIDDEN } from "@/lib/featureFlags";

const ONBOARDING_STEPS_ALL = [
  {
    id: 1,
    title: "Welcome to Cicadus!",
    description: "Your AI-powered research assistant for exploring academic papers and citation networks.",
    icon: Sparkles,
    color: "text-[#67FFAA]",
    bgColor: "bg-[#67FFAA]/10",
  },
  {
    id: 2,
    title: "Research Search",
    description: "Ask research questions and get comprehensive paper recommendations from multiple academic databases.",
    icon: Search,
    color: "text-[#C3FF38]",
    bgColor: "bg-[#C3FF38]/10",
    example: "research quantum computing applications",
  },
  {
    id: 3,
    title: "Citation Trees",
    description: "Visualize how papers connect through citations. Understand the research landscape at a glance.",
    icon: GitBranch,
    color: "text-[#67FFAA]",
    bgColor: "bg-[#67FFAA]/10",
    example: "Show citation tree for arXiv:2501.02493",
  },
  {
    id: 4,
    title: "PDF Analysis",
    description: "Upload PDFs and ask questions about them. Extract citations and analyze paper content.",
    icon: FileText,
    color: "text-[#C3FF38]",
    bgColor: "bg-[#C3FF38]/10",
    example: "Upload a PDF to get started",
  },
  {
    id: 5,
    title: "Projects & Organization",
    description: "Create knowledge bases, organize papers, and use Zen mode for deep research conversations.",
    icon: BookOpen,
    color: "text-[#67FFAA]",
    bgColor: "bg-[#67FFAA]/10",
    example: "Create a project to organize your research",
  },
];

export default function OnboardingFlow({ onComplete, onSkip }) {
  const [currentStep, setCurrentStep] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const ONBOARDING_STEPS = useMemo(
    () => (CITATION_TREE_HIDDEN ? ONBOARDING_STEPS_ALL.filter((s) => s.id !== 3 && s.id !== 4) : ONBOARDING_STEPS_ALL),
    []
  );
  const currentStepData = ONBOARDING_STEPS[currentStep];
  const Icon = currentStepData?.icon || Sparkles;
  const isLastStep = currentStep === ONBOARDING_STEPS.length - 1;
  const progress = ((currentStep + 1) / ONBOARDING_STEPS.length) * 100;

  const handleNext = () => {
    if (isLastStep) {
      handleComplete();
    } else {
      setIsAnimating(true);
      setTimeout(() => {
        setCurrentStep((prev) => prev + 1);
        setIsAnimating(false);
      }, 200);
    }
  };

  const handlePrevious = () => {
    if (currentStep > 0) {
      setIsAnimating(true);
      setTimeout(() => {
        setCurrentStep((prev) => prev - 1);
        setIsAnimating(false);
      }, 200);
    }
  };

  const handleComplete = async () => {
    try {
      const response = await fetch("/api/user/complete-onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      if (response.ok) {
        onComplete();
      } else {
        // Even if API fails, dismiss onboarding
        onComplete();
      }
    } catch (error) {
      console.error("Error completing onboarding:", error);
      // Even if API fails, dismiss onboarding
      onComplete();
    }
  };

  const handleSkip = () => {
    handleComplete();
    if (onSkip) onSkip();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-2xl mx-4 bg-[#1B1B1B] border border-[#67FFAA]/30 rounded-2xl shadow-2xl overflow-hidden">
        {/* Progress Bar */}
        <div className="h-1 bg-[#0A0A0A]">
          <div
            className="h-full bg-gradient-to-r from-[#67FFAA] to-[#C3FF38] transition-all duration-300 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Close Button */}
        <button
          onClick={handleSkip}
          className="absolute top-4 right-4 p-2 hover:bg-[#2A2A2A] rounded-full transition-colors z-10"
          aria-label="Skip onboarding"
        >
          <X className="h-5 w-5 text-white/60 hover:text-white" />
        </button>

        {/* Content */}
        <div className="p-8 md:p-12">
          {/* Step Indicator */}
          <div className="flex items-center justify-center gap-2 mb-8">
            {ONBOARDING_STEPS.map((step, index) => (
              <div
                key={step.id}
                className={cn(
                  "h-2 rounded-full transition-all duration-300",
                  index <= currentStep
                    ? "bg-[#67FFAA] w-8"
                    : "bg-white/20 w-2"
                )}
              />
            ))}
          </div>

          {/* Icon and Content */}
          <div
            className={cn(
              "flex flex-col items-center text-center transition-all duration-300",
              isAnimating ? "opacity-0 scale-95" : "opacity-100 scale-100"
            )}
          >
            <div
              className={cn(
                "w-20 h-20 rounded-2xl flex items-center justify-center mb-6 transition-all duration-300",
                currentStepData.bgColor
              )}
            >
              <Icon className={cn("h-10 w-10", currentStepData.color)} />
            </div>

            <h2 className="text-3xl font-bold text-white mb-4">
              {currentStepData.title}
            </h2>

            <p className="text-lg text-white/70 mb-8 max-w-md">
              {currentStepData.description}
            </p>

            {currentStepData.example && (
              <div className="w-full max-w-md mb-8">
                <div className="bg-[#0A0A0A] border border-[#67FFAA]/20 rounded-lg p-4">
                  <p className="text-sm text-white/50 mb-2">Try this:</p>
                  <code className="text-[#67FFAA] text-sm font-mono">
                    {currentStepData.example}
                  </code>
                </div>
              </div>
            )}
          </div>

          {/* Navigation Buttons */}
          <div className="flex items-center justify-between mt-8">
            <Button
              variant="ghost"
              onClick={currentStep > 0 ? handlePrevious : handleSkip}
              className="text-white/60 hover:text-white"
            >
              {currentStep > 0 ? "Previous" : "Skip"}
            </Button>

            <div className="flex items-center gap-2">
              <span className="text-sm text-white/40">
                {currentStep + 1} / {ONBOARDING_STEPS.length}
              </span>
              <Button
                onClick={handleNext}
                className="bg-gradient-to-r from-[#67FFAA] to-[#C3FF38] text-black hover:opacity-90 font-semibold px-6"
              >
                {isLastStep ? (
                  <>
                    <Check className="h-4 w-4 mr-2" />
                    Get Started
                  </>
                ) : (
                  <>
                    Next
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}



