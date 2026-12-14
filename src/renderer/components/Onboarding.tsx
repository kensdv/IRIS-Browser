import React, { useState, useEffect } from "react";
import { Button } from "./ui";
import { Logo } from "./brand";
import { ArrowRight, Check, Plus } from "lucide-react";

interface OnboardingProps {
  onComplete: () => void;
}

export function Onboarding({ onComplete }: OnboardingProps) {
  const [step, setStep] = useState(1);
  const [binaryDetected, setBinaryDetected] = useState(false);

  useEffect(() => {
    // Simulate binary detection
    setTimeout(() => setBinaryDetected(true), 1000);
  }, []);

  const handleComplete = async () => {
    await window.iris.settings.setOnboardingCompleted(true);
    onComplete();
  };

  const handleCreateProfile = () => {
    onComplete();
    // Navigate to profiles and open the create panel
    window.location.hash = "#/profiles";
    setTimeout(() => {
      const event = new CustomEvent("iris:create-profile");
      window.dispatchEvent(event);
    }, 100);
  };

  return (
    <div className="iris-animate-in fixed inset-0 z-50 flex items-center justify-center bg-[rgba(4,10,14,0.6)] p-4 backdrop-blur-md">
      <div className="iris-scale-in w-full max-w-lg rounded-[var(--iris-radius-2xl)] border border-iris-border bg-iris-bg-raised p-8 shadow-pop">
        {step === 1 && (
          <div className="space-y-6">
            <div className="text-center">
              <div className="mx-auto mb-4 h-20 w-20 overflow-hidden rounded-2xl shadow-glow ring-1 ring-iris-accent/30">
                <Logo size={80} className="rounded-none" />
              </div>
              <h1 className="text-2xl font-bold text-iris-text mb-2">Welcome to IRIS Browser</h1>
              <p className="text-iris-text-dim">
                Your secure anti-detect browser with fingerprint management, proxy support, and portable profiles.
              </p>
            </div>
            <div className="flex justify-end">
              <Button magnetic onClick={() => setStep(2)}>
                Get Started
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h2 className="text-xl font-bold text-iris-text mb-2">Browser Binary</h2>
              <p className="text-iris-text-dim">
                IRIS uses Chromium for browser sessions. We'll auto-detect the best binary for your system.
              </p>
            </div>
            <div className="bg-iris-bg-base border border-iris-border rounded p-4">
              <div className="flex items-center gap-3">
                {binaryDetected ? (
                  <div className="w-8 h-8 rounded-full bg-iris-success/20 flex items-center justify-center">
                    <Check className="w-5 h-5 text-iris-success" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full bg-iris-bg-hover animate-pulse" />
                )}
                <div>
                  <div className="font-medium text-iris-text">
                    {binaryDetected ? "System Chromium detected" : "Detecting browser binary..."}
                  </div>
                  <div className="text-sm text-iris-text-dim">
                    {binaryDetected ? "Ready to use" : "Please wait"}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={() => setStep(3)} disabled={!binaryDetected}>
                Continue
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="text-center">
              <h2 className="text-xl font-bold text-iris-text mb-2">You're all set!</h2>
              <p className="text-iris-text-dim">
                Create your first profile to get started with IRIS Browser.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <Button onClick={handleCreateProfile} className="w-full">
                <Plus className="w-4 h-4 mr-2" />
                Create Your First Profile
              </Button>
              <Button variant="secondary" onClick={handleComplete} className="w-full">
                Skip for now
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
