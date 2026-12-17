import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminSelect, type AdminSelectOption } from '@/features/admin/ui/AdminSelect';

afterEach(cleanup);

const SAMPLE_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Chọn model' },
  { value: 'gpt-6-luna', label: 'gpt-6-luna', mono: true },
  { value: 'claude-opus-5-5', label: 'claude-opus-5-5', mono: true },
  { value: 'locked-model', label: 'locked-model', disabled: true, badge: 'Chưa kiểm tra' },
];

describe('AdminSelect custom dropdown component', () => {
  it('opens custom listbox, supports search filtering, selects enabled option and ignores disabled option', () => {
    const onChange = vi.fn();
    render(
      <AdminSelect
        id="test-model-select"
        ariaLabel="Model"
        value=""
        options={SAMPLE_OPTIONS}
        searchable
        searchPlaceholder="Tìm model…"
        onChange={onChange}
      />,
    );

    // Trigger button opens custom listbox
    const trigger = screen.getByRole('button', { name: /Chọn model/i });
    fireEvent.click(trigger);

    expect(screen.getByRole('listbox', { name: 'Model' })).toBeInTheDocument();

    // Disabled option cannot be selected
    const disabledOpt = screen.getByRole('option', { name: /locked-model/i });
    expect(disabledOpt).toBeDisabled();
    fireEvent.click(disabledOpt);
    expect(onChange).not.toHaveBeenCalled();

    // Search filters visible options
    fireEvent.change(screen.getByPlaceholderText('Tìm model…'), { target: { value: 'claude' } });
    expect(screen.queryByRole('option', { name: /gpt-6-luna/i })).not.toBeInTheDocument();

    const claudeOpt = screen.getByRole('option', { name: /claude-opus-5-5/i });
    fireEvent.click(claudeOpt);
    expect(onChange).toHaveBeenCalledWith('claude-opus-5-5');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('supports Escape close and keeps synchronized native select accessible via label', () => {
    const onChange = vi.fn();
    render(
      <AdminSelect
        id="test-sync-select"
        ariaLabel="Nội dung kiểm tra"
        value="gpt-6-luna"
        options={SAMPLE_OPTIONS}
        onChange={onChange}
      />,
    );

    const nativeSelect = screen.getByLabelText('Nội dung kiểm tra');
    expect(nativeSelect).toHaveValue('gpt-6-luna');
    fireEvent.change(nativeSelect, { target: { value: 'claude-opus-5-5' } });
    expect(onChange).toHaveBeenCalledWith('claude-opus-5-5');

    const trigger = screen.getByRole('button', { name: /gpt-6-luna/i });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
