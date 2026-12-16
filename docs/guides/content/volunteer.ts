// The volunteer guide and its training slideshow. Plain New Zealand English,
// short steps, one task to a page. Check each page against the screens when
// they change, then recapture and rebuild (docs/guides/README.md).
import { CONTACT_EMAIL, WEBSITE } from "./settings";
import type { Guide } from "./types";

export const volunteerGuide: Guide = {
  slug: "satisfy-volunteer-guide",
  title: "Volunteering with Satisfy",
  subtitle: "A step-by-step guide to the Satisfy volunteer app and website",
  short: "Volunteer guide",
  audience: "For Satisfy Food Rescue volunteers",
  size: "phone",
  photo: "team",

  welcome: {
    title: "How to use this guide",
    picture: "app-icon.png",
    body: [
      "Each page shows one thing you might want to do, such as booking a shift or telling us you are away. Follow the steps in order.",
      "The orange numbers in each picture match the numbered steps beside it, so you can see exactly where to tap.",
      `You can use the **Satisfy Volunteers** app on your phone, or the website at **${WEBSITE}** on a phone, tablet or computer. They work the same way and use the same account, so pick whichever suits you. The pictures in this guide are from a phone.`,
      "The names and dates in the pictures are made up. Your screen will show your own shifts and training.",
      "Stuck? There is no need to worry about breaking anything. Ask the volunteer coordinator and they will happily go through it with you.",
    ],
  },

  sections: [
    {
      title: "Getting started",
      summary: "Getting the app, signing up, and signing in for the first time.",
      pages: [
        {
          title: "Get the app or open the website",
          intro: "You can volunteer from your phone, or from any computer or tablet. Use whichever you find easier.",
          picture: "app-qr",
          steps: [
            "**On a phone:** open your camera and point it at the code for your phone: **iPhone** or **Android**. Tap the link that pops up.",
            "The app's page opens in the **App Store** or **Google Play**. Tap **Get** or **Install**. It is free.",
            "Open it from your home screen. The icon says **Satisfy**.",
            `**On a computer or tablet:** go to **${WEBSITE}** in your web browser. The **Website** code opens it on a phone.`,
          ],
          tip: "No code to scan? Open the App Store or Google Play and search for **Satisfy Volunteers**.",
        },
        {
          title: "The front page",
          intro: "The website's front page is where you sign up or sign in.",
          shot: "v-front",
          steps: [
            "New to Satisfy? Tap **Sign up to volunteer** and fill in the form.",
            "Already volunteering with us? Tap **I already volunteer** to sign in.",
          ],
          app: "The app opens straight to its sign-in screen, which has a **Sign up to volunteer** button at the bottom.",
        },
        {
          title: "Sign up to volunteer",
          intro: "New to Satisfy? Tap **Sign up to volunteer** on the front page. The form takes about five minutes.",
          shot: "v-signup",
          steps: [
            "Only want to help at harvests? Tap **Use the Harvest only form** instead. It is a page or two further on in this guide.",
            "Under **About you**, fill in your name, email address, mobile number and your full address: street, suburb or town, and postcode.",
          ],
          app: "Tap **Sign up to volunteer** at the bottom of the app's sign-in screen. The form is the same.",
        },
        {
          title: "Choose how you would like to help",
          intro: "Further down the form.",
          shot: "v-signup-help",
          steps: [
            "Tap each way you would like to help. Choose as many as you like: you can change this later.",
          ],
          tip: "Next, under **When you are free**, tell us the days and times that usually suit you, such as Tuesday mornings.",
          notOnSlides: true,
        },
        {
          title: "Send your application",
          intro: "At the end of the form.",
          shot: "v-signup-send",
          steps: [
            "Give us the name and phone number of someone we can call if anything happens while you are volunteering.",
            "Tick the box to say you have read the privacy policy.",
            "Tap **Send my application**.",
          ],
          tip: "Missed something? The form shows you what to fix, in red, and you can try again.",
          notOnSlides: true,
        },
        {
          title: "What happens next",
          intro: "Once you send it, you see what happens next.",
          shot: "v-signup-sent",
          body: [
            "You get an email straight away: **We have your volunteer application**.",
            "Our volunteer coordinator reads every application. Once you are approved, you get two more emails: **Welcome to Satisfy Food Rescue**, and **Set up your Satisfy volunteer account**, with a button to choose your password.",
          ],
          tip: `Can't see the emails? Check your junk or spam folder. They come from ${CONTACT_EMAIL}.`,
        },
        {
          title: "Harvest only sign-up",
          intro: "For people who only want to help pick fruit and vegetables at harvests.",
          shot: "v-signup-harvest",
          steps: [
            "This form is for harvests only. It does not give you a place at the warehouse or on the pickup routes.",
            "Want to help at the warehouse or on the road as well? Tap **Use the volunteer form** instead.",
          ],
          body: [
            "Fill in the rest as on the volunteer form, then tap **Sign up for harvests**. You are in the harvest pool straight away, and get two emails: **Harvest only: welcome to the Satisfy harvest pool**, and **Harvest only: set up your Satisfy account**, with a button to choose your password.",
          ],
        },
        {
          title: "Choose your password",
          intro: "Open the **Set up your Satisfy volunteer account** email and tap **Set up my account**. This page opens.",
          shot: "v-welcome",
          steps: [
            "Type a password you will remember, then type it again underneath. A short phrase works well.",
            "Tap **Set password and sign in**. You are now signed in.",
          ],
          tip: "The button in the email works once, for 7 days. If it has run out, use **Set up your password** on the sign-in page to get a new one.",
        },
        {
          title: "Already volunteering? Set up your password",
          intro: "If you volunteered with Satisfy before the app, your details are already in it. You just need a password.",
          shot: "v-set-up-password",
          steps: [
            "On the sign-in page, tap **Set up your password**. Type the email address you volunteer with.",
            "Tap **Email me a link**. Open the email we send you and tap its button to choose your password.",
          ],
          tip: "The link in the email works once, for 2 hours. If nothing arrives, check your junk folder, or ask the coordinator which email address we have for you.",
        },
        {
          title: "Sign in",
          intro: "Once you have a password, this is how you sign in each time.",
          shot: "v-sign-in",
          steps: [
            "Type your email address.",
            "Type your password. Tap the eye to see what you typed.",
            "Tap **Sign in**.",
          ],
          tip: "You stay signed in on your own phone or computer, so you will not need to do this every time.",
        },
        {
          title: "Other ways to sign in",
          intro: "If you prefer, you can sign in without typing a password.",
          shot: "v-sign-in-other",
          steps: [
            "If your email address is a Google or Apple account, tap **Continue with Google** or **Continue with Apple**. A passkey lets you sign in with your fingerprint or face once you have set one up.",
            "Never signed in before? Tap **Set up your password**.",
          ],
          notOnSlides: true,
        },
        {
          title: "Forgot your password?",
          intro: "It happens to everyone. You can choose a new one in a couple of minutes.",
          shot: "v-forgot",
          steps: [
            "On the sign-in page, tap **Forgot your password?**, type your email address and tap **Email me a link**. Open the email and tap **Choose a new password**.",
          ],
        },
      ],
    },
    {
      title: "Finding your way around",
      summary: "Home, the buttons along the bottom, and the Me page.",
      pages: [
        {
          title: "Your home screen",
          intro: "Home shows your next shift and anything that needs doing.",
          shot: "v-home",
          steps: [
            "Your next shift: the day, the time, and who you are with. Tap it to see more.",
            "The buttons along the bottom take you around: **Home**, **Shifts**, **Cover**, **Training** and **Me**. An orange number means something is waiting for you there.",
          ],
          app: "On a computer the same buttons are down the left-hand side of the screen.",
        },
        {
          title: "Further down Home",
          intro: "Scroll down Home to see your coming shifts and anything that needs you.",
          shot: "v-home-more",
          steps: [
            "**Can't make one? Mark me away** is the quickest way to tell us you will be away.",
            "Boxes like this tell you about something to do, such as shifts that need cover or training that is due. Tap one to go straight there.",
          ],
          notOnSlides: true,
        },
        {
          title: "The Me page",
          intro: "Everything about you is under **Me**.",
          shot: "v-me",
          steps: [
            "Tap **Me** at the bottom right.",
            "From here you can open your regular slot and absences, harvests, induction, agreements, resources and sign-in settings. Your contact details are further down.",
          ],
          tip: "**Sign out** is on the Me page too. Use it when you have finished on a shared computer.",
        },
      ],
    },
    {
      title: "Your induction",
      summary: "Your Ministry of Justice check, the agreements, and photos. These come before training and shifts.",
      pages: [
        {
          title: "Start your induction",
          intro: "New volunteers start here. Your induction comes before your training and your first shift.",
          shot: "v-induction-start",
          steps: ["On Home, tap **Start my induction**. You can also find it under **Me**, then **Induction**."],
        },
        {
          title: "Your Ministry of Justice check",
          intro: "We ask every volunteer for a free criminal record check from the Ministry of Justice. You request it yourself.",
          shot: "v-induction-moj",
          steps: [
            "Tap **Request it at justice.govt.nz** and follow the Ministry's steps. You need photo ID, such as a driver licence or passport.",
            `The check comes by email, usually within 20 working days. Forward it to **${CONTACT_EMAIL}**, or bring it in. The coordinator records it and this step ticks itself off.`,
          ],
        },
        {
          title: "No computer or printer? That's fine",
          intro: "You do not need a computer, printer or scanner for your Ministry of Justice check.",
          shot: "v-induction-help",
          steps: ["Tap **Ask for a hand** to email the coordinator. They are happy to sit down with you and do it together."],
          notOnSlides: true,
        },
        {
          title: "Read the agreements",
          intro: "Please read these before you come in, even for training. They cover how we look after each other and the people we help.",
          shot: "v-induction-read",
          steps: ["Tap each one's title to open or close it, and read it through."],
        },
        {
          title: "Sign the agreements",
          intro: "Once you have read them, sign them all together.",
          shot: "v-induction-sign",
          steps: [
            "Tick the box for each one to say you have read it.",
            "Tap **Confirm and sign**.",
          ],
          tip: "You can read them again any time under **Me**, then **Agreements**. If one changes, we will ask you to read it again.",
        },
        {
          title: "Photos and video",
          intro: "We love sharing what volunteers do. Either answer is fine, and it makes no difference to your volunteering.",
          shot: "v-induction-photos",
          steps: [
            "Choose **Yes** or **No** for photos.",
            "Choose **Yes** or **No** for videos.",
            "Tap **Save my answers**.",
          ],
          tip: "To change your answer later, talk to the volunteer coordinator.",
        },
      ],
    },
    {
      title: "Training",
      summary: "Online modules, in-person sessions, and keeping your training up to date.",
      pages: [
        {
          title: "Your training",
          intro: "Tap **Training** at the bottom to see the training your roles need and where you are up to.",
          shot: "v-training",
          steps: [
            "**Complete** in green means it is done and up to date.",
            "**Due soon** means it runs out within 30 days. Do it now and nothing gets blocked. **Overdue** or **Not started** stops you booking shifts that need it.",
          ],
        },
        {
          title: "When training runs out",
          intro: "Some training needs a refresher every year. We remind you by email a month before.",
          shot: "v-training-overdue",
          steps: ["If a refresher runs out, Home tells you which one and what it pauses. Tap it to go straight to that refresher. Most take about ten minutes online."],
          tip: "Shifts already in your diary stay booked. It is only new bookings that wait.",
          notOnSlides: true,
        },
        {
          title: "Do an online module: read",
          intro: "Online modules are done in the app. Tap a module on the Training page to open it.",
          shot: "v-module-read",
          steps: [
            "This shows where the module is up to.",
            "Read each point, all the way to the end.",
          ],
        },
        {
          title: "Do an online module: watch and confirm",
          intro: "At the end there may be a short video to watch.",
          shot: "v-module-confirm",
          steps: [
            "Tap the video and watch it. When you come back, it shows as opened.",
            "Tick the box to say you have read and understood it.",
            "Tap **Record completion**. Your training shows as **Complete** straight away.",
          ],
          tip: "The tick box unlocks once you have read to the end and opened every video.",
        },
        {
          title: "Book an in-person session",
          intro: "Your initial visit and in-person training are booked on the Training page, under **Upcoming sessions**.",
          shot: "v-session",
          steps: [
            "Each session shows the day, time, place and who is running it.",
            "Tap **I'll be there** to book. Tap **Can't** if the time does not suit.",
          ],
          tip: "New volunteers start with an **Initial Visit**: you meet the team and get shown around the warehouse.",
        },
        {
          title: "You're booked in",
          intro: "We email you to confirm, and the session shows on your Home and Shifts pages.",
          shot: "v-session-booked",
          steps: ["**You're booked in** shows on the session. Plans changed? Tap **Can't make it**."],
          notOnSlides: true,
        },
      ],
    },
    {
      title: "Shifts",
      summary: "Seeing the week, booking and cancelling shifts, and covering for others.",
      pages: [
        {
          title: "See the shifts for the week",
          intro: "Tap **Shifts** to see every shift from Monday to Friday.",
          shot: "v-shifts",
          steps: [
            "Tap **Shifts** at the bottom.",
            "Your own shifts are marked. **Your regular slot** means it is your usual day.",
            "Use the arrows to look at next week or the week before.",
          ],
          tip: "A grey box saying some shifts are locked tells you why, and has a link to sort it out: **Go to my training** for a refresher, or **Ask to change my roles** if you would like to try something new.",
        },
        {
          title: "Book a shift",
          intro: "Tap any shift to see what it involves and who is on.",
          shot: "v-shift-book",
          steps: ["Tap **Book this shift**. It shows on your Home page, and we send you a reminder the afternoon before."],
          tip: "If the button is missing, the shift is full, or it needs training you have not done yet. The page says which.",
        },
        {
          title: "Cancel a booking",
          intro: "If you can no longer make a shift you booked, cancel it so someone else can take your place.",
          shot: "v-shift-booked",
          steps: [
            "**You're booked on** shows on shifts you have booked.",
            "Tap **Cancel my booking**.",
          ],
        },
        {
          title: "Confirm you want to cancel",
          intro: "We check before cancelling, in case you tapped by mistake.",
          shot: "v-shift-cancel",
          steps: ["Tap **Cancel booking**. Tap **Keep booking** if you changed your mind."],
          tip: "For your regular slot, use **Mark me away** instead (see the next section). That way your place comes back when you return.",
          notOnSlides: true,
        },
        {
          title: "Cover a shift",
          intro: "When someone is away, their shift needs cover. You can help out.",
          shot: "v-cover",
          steps: [
            "Tap **Cover** at the bottom. The orange number is how many shifts you could cover.",
            "Tap **I can cover this** and the shift is yours. We email you to say thank you.",
          ],
        },
        {
          title: "Last-minute cover requests",
          intro: "Happy to help at short notice? We can tell you when a shift you can do needs someone in the next day or two.",
          shot: "v-last-minute",
          steps: [
            "Under **Me**, scroll down and turn on **Send me last-minute cover requests**.",
            "Tap **Save changes**.",
          ],
          app: "In the app the switch saves straight away. Requests come as a notification on your phone, so turn notifications on when the app asks.",
        },
      ],
    },
    {
      title: "Your regular slot and time away",
      summary: "Your usual day, and telling us when you can't make it.",
      pages: [
        {
          title: "Your regular slot",
          intro: "Most volunteers have a regular slot: the same shift each week, or less often. The coordinator sets it up with you.",
          shot: "v-slot",
          steps: [
            "Under **Me**, tap **My regular slot and absences** to see your usual day and time.",
            "Going to be away? Use **Mark me away** on the same page (see the next page).",
          ],
        },
        {
          title: "Mark yourself away",
          intro: "Holiday or sick? Tell us the dates and your shifts go to someone who can cover.",
          shot: "v-away",
          steps: [
            "Tap **From** and **To** and choose the first and last day you will be away.",
            "Choose **Holiday**, **Sick** or **Other**. You can add a note for the coordinator if you like.",
            "Check which of your shifts this releases for cover.",
            "Tap **Mark me away**.",
          ],
          tip: "Only the coordinator sees the reason. Other volunteers just see that you are away.",
        },
        {
          title: "Your time away is saved",
          intro: "Your absence shows under **Upcoming absences**. Your slot picks up again when you are back.",
          shot: "v-away-done",
          steps: [
            "Your dates, and how many shifts were released for cover.",
            "Back sooner? Tap the bin to remove the absence. Any shift nobody has covered yet comes back to you.",
          ],
          notOnSlides: true,
        },
      ],
    },
    {
      title: "Harvests",
      summary: "Joining the harvest pool, signing up for a harvest, and leading one.",
      pages: [
        {
          title: "Join the harvest pool",
          intro: "When fruit is ready, we pick it from orchards and backyard trees. Anyone in the harvest pool hears about each harvest.",
          shot: "v-harvest-join",
          steps: [
            "Under **Me**, tap **Harvest**, then **Count me in for harvests**.",
            "Do the harvest training online first. Harvests open up once it is all **Complete**.",
          ],
          tip: "When a harvest is on, everyone in the pool gets an email and a notification. The first to sign up get the places.",
        },
        {
          title: "Harvest-only volunteers",
          intro: "If you only help at harvests, the app is simpler.",
          shot: "v-harvest-only",
          steps: ["Your buttons are **Home**, **Harvest**, **Training** and **Me**. Harvest has every harvest coming up."],
          tip: "Would you like to help regularly too? Under **Me**, tap **Ask to help regularly**.",
          notOnSlides: true,
        },
        {
          title: "Find a harvest",
          intro: "Upcoming harvests are listed on the Harvest page.",
          shot: "v-harvest-list",
          steps: ["Tap a harvest to see where and when it is, and how many places are left."],
        },
        {
          title: "Sign up for a harvest",
          intro: "Each harvest has its own site induction: the health and safety for that place.",
          shot: "v-harvest-signup",
          steps: [
            "Read the **Site induction**.",
            "Tick the box to say you have read it and accept it.",
            "Tap **Sign me up**.",
          ],
          tip: "For privacy, you see how many others are going, not their names. Your harvest lead is named on the page.",
        },
        {
          title: "Leading a harvest",
          intro: "If you are a harvest's lead, you keep track of who is there, so everyone is accounted for in an emergency.",
          shot: "v-harvest-lead",
          steps: ["On the day, Home says **You're leading** the harvest. Tap it to see your crew. You can also find it under **Me**, then **Harvest attendance**."],
          tip: "Can't make it? Let a coordinator know, so they can find another lead. A lead can't cancel their own place.",
        },
        {
          title: "Sign pickers in",
          intro: "Your crew is listed with their phone numbers.",
          shot: "v-harvest-attendance",
          steps: [
            "When someone arrives, tap **Sign in** beside their name.",
            "If someone does not come, tap **No-show**.",
            "Tap the phone to call someone who is running late.",
          ],
        },
        {
          title: "Sign pickers out",
          intro: "Sign each person out as they leave, so you know who is still on site.",
          shot: "v-harvest-signed-in",
          steps: [
            "**On site** shows who has arrived. The top of the page counts them.",
            "When they leave, tap **Sign out**.",
          ],
          tip: "Tapped the wrong button? **Undo** takes back the last mark, once you confirm. Missed someone? You can still mark them for up to 7 days after the harvest.",
        },
      ],
    },
    {
      title: "Me and my details",
      summary: "Resources, your details, changing your roles and your password.",
      pages: [
        {
          title: "Resources and policies",
          intro: "Health and safety information, policies, guides and videos are under **Me**, then **Resources**. Have a look whenever you like.",
          shot: "v-resources",
          steps: ["Tap anything to read it or play the video. **New** marks something added recently."],
        },
        {
          title: "Keep your details up to date",
          intro: "Under **Me**, scroll down to your contact details.",
          shot: "v-profile",
          steps: [
            "Change your mobile number or your address here if they change. Your address is underneath: street, suburb or town, and postcode.",
            "Your emergency contact: who we call if something happens to you on a shift.",
          ],
          tip: "Tap **Save changes** at the bottom when you are done. To change your email address, ask the coordinator.",
        },
        {
          title: "Ask to change your roles",
          intro: "Your roles decide which shifts you can book. To try something new, ask the coordinator.",
          shot: "v-roles",
          steps: [
            "Under **Me**, tap **Ask to change my roles** and say what you would like to do.",
            "Tap **Send request**. The coordinator will be in touch.",
          ],
        },
        {
          title: "Change your password",
          intro: "Under **Me**, tap **Sign-in and security**.",
          shot: "v-security",
          steps: [
            "Type the password you use now.",
            "Type your new password, and again underneath.",
            "Tap **Change password**.",
          ],
          app: "The app sends you to the website to change your password: under **Me**, tap **Password and Google on the website**. You can add a passkey to your phone under **Me** in the app.",
          notOnSlides: true,
        },
      ],
    },
  ],

  help: {
    title: "Need a hand?",
    body: [
      `Email the volunteer coordinator at **${CONTACT_EMAIL}**, or ask anyone at the warehouse. Nobody minds going through it with you.`,
      "If something on the screen does not look like this guide, the app may have been updated since it was printed. The steps will be much the same.",
      "Ngā mihi nui for volunteering with Satisfy. Every shift puts kai on someone's table.",
    ],
  },
};
