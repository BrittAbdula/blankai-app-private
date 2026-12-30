import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import BackToTopButton from "@/components/BackToTopButton";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { HUBS, landingPages, type HubKey } from "./data/landingPages";
import Home from "./pages/Home";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";

const ScreenshotRedactor = lazy(() => import("./pages/ScreenshotRedactor"));
const OpenAIImageChecker = lazy(() => import("./pages/OpenAIImageChecker"));
const VideoMetadataRemover = lazy(() => import("./pages/VideoMetadataRemover"));
const AiInfoRemover = lazy(() => import("./pages/AiInfoRemover"));
const ImageDiff = lazy(() => import("./pages/ImageDiff"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const ExifViewer = lazy(() => import("./pages/ExifViewer"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const HubPage = lazy(() => import("./pages/HubPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

function Router() {
  return (
    <Switch>
      <Route path={"/"} component={Home} />
      <Route path={"/openai-image-checker"} component={OpenAIImageChecker} />
      <Route path={"/video-metadata-remover"} component={VideoMetadataRemover} />
      <Route path={"/ai-info-remover"} component={AiInfoRemover} />
      <Route path={"/screenshot-redactor"} component={ScreenshotRedactor} />
      <Route path={"/image-diff"} component={ImageDiff} />
      <Route path={"/exif-viewer"} component={ExifViewer} />
      {(Object.keys(HUBS) as HubKey[]).map((key) => (
        <Route key={key} path={HUBS[key].path}>
          <HubPage hubKey={key} />
        </Route>
      ))}
      {landingPages.map((page) => (
        <Route key={page.slug} path={`/${page.slug}`}>
          <LandingPage slug={page.slug} />
        </Route>
      ))}
      <Route path={"/blog"} component={Blog} />
      <Route path={"/blog/:slug"} component={BlogPost} />
      <Route path={"/privacy"} component={PrivacyPolicy} />
      <Route path={"/terms"} component={TermsOfService} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <Suspense fallback={<div role="status" className="min-h-screen bg-background px-6 py-32 text-center text-muted-foreground">Loading page…</div>}>
            <Router />
          </Suspense>
          <BackToTopButton />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
