import { FeaturesSection } from '../components/FeaturesSection.jsx';
import { HeroSection } from '../components/HeroSection.jsx';
import { SearchBarSection } from '../components/SearchBarSection.jsx';
import { WorkflowSection } from '../components/WorkflowSection.jsx';

export function HomePage() {
  return (
    <>
      <HeroSection />
      <SearchBarSection />
      <FeaturesSection />
      <WorkflowSection />
    </>
  );
}
