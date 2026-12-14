import React, { useState } from "react";
import {
  Button,
  Input,
  Select,
  Checkbox,
  Toggle,
  Modal,
  Tooltip,
  Badge,
  Table,
  Tabs,
  Toast,
  Spinner,
  EmptyState,
  Magnetic,
  SpringNumber,
  SegmentedControl
} from "../components/ui";
import { useTheme } from "../components/ThemeProvider";

export function Styleguide() {
  const { theme, setTheme } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const [toastOpen, setToastOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [toggled, setToggled] = useState(false);
  const [springValue, setSpringValue] = useState(1240);
  const [segment, setSegment] = useState("all");

  const tableData = [
    { name: "Profile 1", status: "Active", lastUsed: "2 hours ago" },
    { name: "Profile 2", status: "Inactive", lastUsed: "3 days ago" },
    { name: "Profile 3", status: "Active", lastUsed: "1 day ago" }
  ];

  const tabs = [
    {
      id: "overview",
      label: "Overview",
      content: <p className="text-iris-text">Overview content here.</p>
    },
    {
      id: "settings",
      label: "Settings",
      content: <p className="text-iris-text">Settings content here.</p>
    }
  ];

  return (
    <div className="min-h-screen bg-iris-bg-deep p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-2xl font-medium text-iris-text">IRIS Design System</h1>
          <Button
            variant="secondary"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            Switch to {theme === "light" ? "dark" : "light"} theme
          </Button>
        </div>

        {/* Buttons */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Buttons</h2>
          <div className="flex flex-wrap gap-4">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap gap-4 mt-4">
            <Button variant="primary" size="sm">Small</Button>
            <Button variant="primary" size="md">Medium</Button>
            <Button variant="primary" size="lg">Large</Button>
          </div>
        </section>

        {/* Inputs */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Inputs</h2>
          <div className="flex flex-col gap-4 max-w-md">
            <Input label="Username" placeholder="Enter username" />
            <Input label="Email" placeholder="Enter email" type="email" />
            <Input label="Password" placeholder="Enter password" type="password" />
            <Input label="Error State" error="This field is required" />
          </div>
        </section>

        {/* Select */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Select</h2>
          <div className="max-w-md">
            <Select
              label="Choose an option"
              options={[
                { value: "1", label: "Option 1" },
                { value: "2", label: "Option 2" },
                { value: "3", label: "Option 3" }
              ]}
            />
          </div>
        </section>

        {/* Checkbox & Toggle */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Checkbox & Toggle</h2>
          <div className="flex flex-col gap-4">
            <Checkbox label="Accept terms and conditions" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <Checkbox label="Disabled checkbox" disabled />
            <Toggle label="Enable notifications" checked={toggled} onChange={(e) => setToggled(e.target.checked)} />
            <Toggle label="Disabled toggle" disabled />
          </div>
        </section>

        {/* Badges */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Badges</h2>
          <div className="flex flex-wrap gap-4">
            <Badge variant="default">Default</Badge>
            <Badge variant="success">Success</Badge>
            <Badge variant="warn">Warning</Badge>
            <Badge variant="danger">Danger</Badge>
            <Badge variant="gold">Gold</Badge>
          </div>
        </section>

        {/* Tooltip */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Tooltip</h2>
          <div className="flex gap-4">
            <Tooltip content="This is a tooltip">
              <Button variant="secondary">Hover me</Button>
            </Tooltip>
          </div>
        </section>

        {/* Modal */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Modal</h2>
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            Open Modal
          </Button>
          <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Example Modal">
            <p className="text-iris-text mb-4">This is a modal dialog content.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => setModalOpen(false)}>
                Confirm
              </Button>
            </div>
          </Modal>
        </section>

        {/* Table */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Table</h2>
          <Table
            columns={[
              { key: "name", label: "Name" },
              { key: "status", label: "Status" },
              { key: "lastUsed", label: "Last Used" }
            ]}
            data={tableData}
          />
        </section>

        {/* Tabs */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Tabs</h2>
          <Tabs tabs={tabs} />
        </section>

        {/* Toast */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Toast</h2>
          <Button variant="primary" onClick={() => setToastOpen(true)}>
            Show Toast
          </Button>
          {toastOpen && (
            <Toast
              variant="success"
              message="Operation completed successfully!"
              onClose={() => setToastOpen(false)}
            />
          )}
        </section>

        {/* Motion */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Motion</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Magnetic strength={0.32}>
              <Button variant="primary">Magnetic primary</Button>
            </Magnetic>
            <SegmentedControl
              value={segment}
              onChange={setSegment}
              ariaLabel="Motion demo segment"
              options={[
                { value: "all", label: "All" },
                { value: "running", label: "Running" },
                { value: "idle", label: "Idle" }
              ]}
            />
            <div className="flex items-center gap-2 rounded-[var(--iris-radius-md)] border border-iris-border bg-iris-bg-subtle px-3 py-1.5 shadow-[var(--iris-inset-depth)]">
              <span className="text-[11px] uppercase tracking-[0.12em] text-iris-text-muted">Spring</span>
              <SpringNumber value={springValue} className="text-sm font-semibold text-iris-text" />
              <button
                type="button"
                onClick={() => setSpringValue((value) => value + 137)}
                className="iris-tactile rounded-[var(--iris-radius-xs)] border border-iris-border bg-iris-bg-raised px-1.5 py-0.5 text-xs text-iris-text-dim hover:text-iris-text"
              >
                +137
              </button>
            </div>
          </div>
        </section>

        {/* Spinner */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Spinner</h2>
          <div className="flex gap-4 items-center">
            <Spinner size="sm" />
            <Spinner size="md" />
            <Spinner size="lg" />
          </div>
        </section>

        {/* Empty State */}
        <section className="mb-8">
          <h2 className="text-lg font-medium text-iris-text mb-4">Empty State</h2>
          <EmptyState
            title="No profiles found"
            description="Create your first profile to get started."
            action={<Button variant="primary">Create Profile</Button>}
          />
        </section>
      </div>
    </div>
  );
}
