import Icon from './Icon';

interface InfoTipProps {
    text: string;
}

// A small (i) icon that reveals `text` on hover or keyboard focus. It is a button
// so it can take focus — the old hover-only span was unreachable without a mouse —
// and the text doubles as its accessible name.
function InfoTip({ text }: InfoTipProps) {
    return (
        <button type="button" className="info-tip" aria-label={text} data-tooltip={text}>
            <Icon name="info" size={15} />
        </button>
    );
}

export default InfoTip;
