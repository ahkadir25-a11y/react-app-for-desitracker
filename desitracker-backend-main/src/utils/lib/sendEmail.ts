import nodeMailer from 'nodemailer';
import config from '../../config';

// Create the transporter once at startup to reuse connections
const transporter = nodeMailer.createTransport({
  host: config.smptHost,
  port: Number(config.smptPort),
  secure: Number(config.smptPort) === 465, // true for 465, false for other ports (like 587)
  auth: {
    user: config.nodemailerUser,
    pass: config.nodemailerPass,
  },
  // debug: true, // Only enable if needed
  // logger: true 
} as nodeMailer.TransportOptions);

const sendEmail = async (options: any) => {
  const mailOptions = {
    from: config.nodemailerUser,
    to: options.email,
    subject: options.subject,
    html: options.message,
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'X-Mailer': 'Deshi Tracker Mailer',
      'Content-Language': 'en',
    },
  };

  try {
    // Sending the email and capturing the result
    const result = await transporter.sendMail(mailOptions);
    return result?.messageId;
  } catch (error: any) {
    console.error(`Failed to send email to ${options.email}: ${error?.message}`);
    throw new Error('Failed to send email');
  }
};

export default sendEmail;
