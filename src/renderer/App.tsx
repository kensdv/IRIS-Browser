import React from "react";

const App: React.FC = () => {
  return (
    <div className="h-screen w-screen flex items-center justify-center bg-iris-base text-iris-light">
      <div className="text-center">
        <h1 className="text-3xl font-light tracking-widest mb-2">IRIS Browser</h1>
        <p className="text-sm opacity-70 font-mono">— booting</p>
      </div>
    </div>
  );
};

export default App;
