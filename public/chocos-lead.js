const inquiryForm = document.getElementById('advertising-inquiry');
const inquiryStatus = document.getElementById('advertising-status');
let inquiryEventId;
let lastInquiry;

inquiryForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = inquiryForm.querySelector('button[type="submit"]');
  const fields = Object.fromEntries(new FormData(inquiryForm));
  const currentInquiry = JSON.stringify(fields);
  if (currentInquiry !== lastInquiry) {
    inquiryEventId = crypto.randomUUID();
    lastInquiry = currentInquiry;
  }
  button.disabled = true;
  inquiryStatus.textContent = 'Sending…';
  try {
    const response = await fetch('/api/advertising-inquiry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...fields, eventId: inquiryEventId })
    });
    if (!response.ok) throw new Error('Submission failed.');
    const { eventId } = await response.json();
    inquiryForm.reset();
    lastInquiry = undefined;
    inquiryStatus.textContent = 'Thanks. Local Service Insider received your inquiry and will follow up by email.';
    window.fbq?.('trackSingle', '3101428330208007', 'Lead', { content_name: 'Advertising inquiry' }, { eventID: eventId });
  } catch {
    inquiryStatus.textContent = 'We couldn’t send your inquiry. Please try again.';
  } finally {
    button.disabled = false;
  }
});
