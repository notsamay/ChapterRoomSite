import SetupSteps from "./SetupSteps";
import Title from "./Title";

// Up and running in 20 minutes: the headline beside the promise and the button, then one rail with
// the three steps of night one. (Officer tools moved to Officers.tsx, with the web portal.)
export default function Setup() {
  return (
    <section id="how" className="cr-band cr-g-ivory cr-how2">
      <div className="cr-wrap">
        <div className="cr-band-head" data-reveal>
          <div className="cr-head">
            <Title eyebrow="Getting started / one evening" text="up and running / in 20 minutes." />
          </div>
          <div className="cr-band-side">
            <p className="cr-sub">Start your org at 9:00. Everyone’s in by 9:20, each in the right role.</p>
            <a href="#join" className="cr-btn">
              Join the waiting room
            </a>
          </div>
        </div>
        <SetupSteps />
      </div>
    </section>
  );
}
